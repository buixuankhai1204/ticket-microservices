package stripe

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

const (
	DefaultAPIURL = "https://api.stripe.com"

	SignatureHeader    = "Stripe-Signature"
	DefaultTolerance   = 5 * time.Minute
	minSessionLifetime = 31 * time.Minute
	maxSessionLifetime = 23 * time.Hour

	statusOpen     = "open"
	statusComplete = "complete"
	statusExpired  = "expired"
	payStatusPaid  = "paid"
	payStatusUnpd  = "unpaid"
)

type Config struct {
	SecretKey     string
	WebhookSecret string
	APIURL        string
	Currency      string
	ReturnURL     string
	Tolerance     time.Duration
	HTTP          httpx.Options
	Now           func() time.Time
}

type Provider struct {
	cfg    Config
	client *httpx.Client
}

func New(cfg Config) *Provider {
	if cfg.APIURL == "" {
		cfg.APIURL = DefaultAPIURL
	}
	cfg.APIURL = strings.TrimRight(cfg.APIURL, "/")
	if cfg.Currency == "" {
		cfg.Currency = "VND"
	}
	if cfg.Tolerance <= 0 {
		cfg.Tolerance = DefaultTolerance
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	return &Provider{cfg: cfg, client: httpx.New(cfg.HTTP)}
}

func (p *Provider) configured() bool {
	return p.cfg.SecretKey != "" && p.cfg.WebhookSecret != ""
}

func (p *Provider) currency() string {
	return strings.ToLower(p.cfg.Currency)
}

func (p *Provider) headers(idempotencyKey string) map[string]string {
	h := map[string]string{
		"Authorization": "Bearer " + p.cfg.SecretKey,
		"Content-Type":  "application/x-www-form-urlencoded",
	}
	if idempotencyKey != "" {
		h["Idempotency-Key"] = idempotencyKey
	}
	return h
}

type session struct {
	ID              string `json:"id"`
	URL             string `json:"url"`
	Status          string `json:"status"`
	PaymentStatus   string `json:"payment_status"`
	PaymentIntent   string `json:"payment_intent"`
	ClientReference string `json:"client_reference_id"`
	AmountTotal     int64  `json:"amount_total"`
	Currency        string `json:"currency"`
	ExpiresAt       int64  `json:"expires_at"`
}

func decodeSession(body []byte) (session, error) {
	var s session
	if err := json.Unmarshal(body, &s); err != nil || s.ID == "" {
		return session{}, &domain.ProviderError{Transient: true, Reason: "unreadable session response"}
	}
	return s, nil
}

func (p *Provider) CreateSession(ctx context.Context, req domain.SessionRequest) (domain.Session, error) {
	if !p.configured() {
		return domain.Session{}, domain.ErrNotConfigured
	}
	returnURL := req.ReturnURL
	if returnURL == "" {
		returnURL = p.cfg.ReturnURL
	}
	if returnURL == "" {
		return domain.Session{}, &domain.ProviderError{Reason: "return url missing"}
	}
	now := p.cfg.Now()
	providerExpiry := req.ExpiresAt
	if earliest := now.Add(minSessionLifetime); providerExpiry.Before(earliest) {
		providerExpiry = earliest
	}
	if latest := now.Add(maxSessionLifetime); providerExpiry.After(latest) {
		providerExpiry = latest
	}
	name := req.Description
	if name == "" {
		name = "Booking " + req.BookingID.String()
	}
	currency := p.currency()
	if req.Currency != "" && !strings.EqualFold(req.Currency, p.cfg.Currency) {
		return domain.Session{}, &domain.ProviderError{Reason: "currency differs from the configured currency"}
	}

	form := url.Values{}
	form.Set("mode", "payment")
	form.Set("client_reference_id", req.PaymentID.String())
	form.Set("success_url", returnURL)
	form.Set("cancel_url", returnURL)
	form.Set("expires_at", strconv.FormatInt(providerExpiry.Unix(), 10))
	form.Set("payment_method_types[0]", "card")
	form.Set("line_items[0][quantity]", "1")
	form.Set("line_items[0][price_data][currency]", currency)
	form.Set("line_items[0][price_data][unit_amount]", strconv.FormatInt(req.Amount, 10))
	form.Set("line_items[0][price_data][product_data][name]", name)
	form.Set("metadata[payment_id]", req.PaymentID.String())
	form.Set("metadata[booking_id]", req.BookingID.String())
	form.Set("payment_intent_data[metadata][payment_id]", req.PaymentID.String())

	resp, err := p.client.Do(ctx, http.MethodPost, p.cfg.APIURL+"/v1/checkout/sessions", p.headers(req.PaymentID.String()), []byte(form.Encode()))
	if err != nil {
		return domain.Session{}, conflictAsTransient(resp, err)
	}
	s, err := decodeSession(resp.Body)
	if err != nil {
		return domain.Session{}, err
	}
	if s.URL == "" {
		return domain.Session{}, &domain.ProviderError{Transient: true, Reason: "session response has no url"}
	}
	return domain.Session{RedirectURL: s.URL, ProviderRef: s.ID, ExpiresAt: req.ExpiresAt}, nil
}

func conflictAsTransient(resp httpx.Response, err error) error {
	if resp.Status == http.StatusConflict {
		return &domain.ProviderError{Transient: true, Reason: "request in progress"}
	}
	return err
}

func (p *Provider) retrieve(ctx context.Context, ref string) (session, error) {
	resp, err := p.client.Do(ctx, http.MethodGet, p.cfg.APIURL+"/v1/checkout/sessions/"+url.PathEscape(ref), p.headers(""), nil)
	if err != nil {
		return session{}, err
	}
	return decodeSession(resp.Body)
}

func (p *Provider) ExpireSession(ctx context.Context, providerRef string) error {
	if !p.configured() {
		return domain.ErrNotConfigured
	}
	if providerRef == "" {
		return nil
	}
	resp, err := p.client.Do(ctx, http.MethodPost, p.cfg.APIURL+"/v1/checkout/sessions/"+url.PathEscape(providerRef)+"/expire", p.headers(""), nil)
	if err == nil {
		s, derr := decodeSession(resp.Body)
		if derr != nil {
			return derr
		}
		return sessionExpired(s)
	}
	if domain.IsTransientProviderError(err) || resp.Status != http.StatusBadRequest {
		return conflictAsTransient(resp, err)
	}
	s, rerr := p.retrieve(ctx, providerRef)
	if rerr != nil {
		return rerr
	}
	return sessionExpired(s)
}

func sessionExpired(s session) error {
	switch s.Status {
	case statusExpired:
		return nil
	case statusComplete:
		return domain.ErrSessionCompleted
	default:
		return &domain.ProviderError{Transient: true, Reason: "session still " + s.Status}
	}
}

func (p *Provider) QueryStatus(ctx context.Context, q domain.StatusQuery) (domain.ProviderStatus, error) {
	if !p.configured() {
		return domain.ProviderStatus{}, domain.ErrNotConfigured
	}
	if q.ProviderRef == "" {
		return domain.ProviderStatus{Outcome: domain.OutcomeExpired}, nil
	}
	s, err := p.retrieve(ctx, q.ProviderRef)
	if err != nil {
		return domain.ProviderStatus{}, err
	}
	switch {
	case s.Status == statusComplete && s.PaymentStatus == payStatusPaid:
		return domain.ProviderStatus{Outcome: domain.OutcomePaid}, nil
	case s.Status == statusComplete && s.PaymentStatus == payStatusUnpd:
		return domain.ProviderStatus{Outcome: domain.OutcomePending}, nil
	case s.Status == statusExpired:
		return domain.ProviderStatus{Outcome: domain.OutcomeExpired}, nil
	case s.Status == statusOpen:
		return domain.ProviderStatus{Outcome: domain.OutcomePending}, nil
	default:
		return domain.ProviderStatus{}, &domain.ProviderError{Transient: true, Reason: "unmapped session status " + s.Status + "/" + s.PaymentStatus}
	}
}

type refund struct {
	ID     string `json:"id"`
	Status string `json:"status"`
}

func (p *Provider) Refund(ctx context.Context, req domain.RefundRequest) (string, error) {
	if !p.configured() {
		return "", domain.ErrNotConfigured
	}
	if req.ProviderRef == "" {
		return "", &domain.ProviderError{Reason: "refund needs a session reference"}
	}
	s, err := p.retrieve(ctx, req.ProviderRef)
	if err != nil {
		return "", err
	}
	if s.Status != statusComplete || s.PaymentStatus != payStatusPaid || s.PaymentIntent == "" {
		return "", &domain.ProviderError{Reason: "session has no captured payment to refund"}
	}
	form := url.Values{}
	form.Set("payment_intent", s.PaymentIntent)
	form.Set("amount", strconv.FormatInt(req.Amount, 10))
	form.Set("metadata[payment_id]", req.PaymentID.String())
	resp, err := p.client.Do(ctx, http.MethodPost, p.cfg.APIURL+"/v1/refunds", p.headers(req.PaymentID.String()), []byte(form.Encode()))
	if err != nil {
		return "", conflictAsTransient(resp, err)
	}
	var r refund
	if err := json.Unmarshal(resp.Body, &r); err != nil || r.ID == "" {
		return "", &domain.ProviderError{Transient: true, Reason: "unreadable refund response"}
	}
	switch r.Status {
	case "succeeded":
		return r.ID, nil
	case "failed", "canceled":
		return "", &domain.ProviderError{Reason: "refund " + r.Status}
	default:
		return "", &domain.ProviderError{Transient: true, Reason: "refund not yet confirmed, status " + r.Status}
	}
}

type event struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Data struct {
		Object session `json:"object"`
	} `json:"data"`
}

func (p *Provider) signatureValid(header string, body []byte) bool {
	var ts string
	var sigs []string
	for _, part := range strings.Split(header, ",") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok {
			continue
		}
		switch k {
		case "t":
			ts = v
		case "v1":
			sigs = append(sigs, v)
		}
	}
	secs, err := strconv.ParseInt(ts, 10, 64)
	if err != nil || len(sigs) == 0 {
		return false
	}
	age := p.cfg.Now().Sub(time.Unix(secs, 0))
	if age > p.cfg.Tolerance || age < -p.cfg.Tolerance {
		return false
	}
	mac := hmac.New(sha256.New, []byte(p.cfg.WebhookSecret))
	mac.Write([]byte(ts + "."))
	mac.Write(body)
	want := mac.Sum(nil)
	valid := false
	for _, s := range sigs {
		got, err := hex.DecodeString(s)
		if err == nil && hmac.Equal(want, got) {
			valid = true
		}
	}
	return valid
}

func (p *Provider) ParseWebhook(req domain.WebhookRequest, amountOf domain.AmountLookup) (domain.WebhookEvent, error) {
	if !p.configured() {
		return domain.WebhookEvent{}, domain.ErrNotConfigured
	}
	if !p.signatureValid(http.Header(req.Header).Get(SignatureHeader), req.Body) {
		return domain.WebhookEvent{}, domain.ErrInvalidSignature
	}
	var ev event
	if err := json.Unmarshal(req.Body, &ev); err != nil || ev.ID == "" {
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	obj := ev.Data.Object
	outcome, relevant := outcomeOf(ev.Type, obj)
	if !relevant {
		return domain.WebhookEvent{Key: ev.ID, Outcome: domain.OutcomePending}, nil
	}
	paymentID, err := uuid.Parse(obj.ClientReference)
	if err != nil {
		return domain.WebhookEvent{}, domain.ErrUnknownPayment
	}
	want, found := amountOf(paymentID)
	if !found {
		return domain.WebhookEvent{}, domain.ErrUnknownPayment
	}
	if obj.Currency == "" {
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	if obj.AmountTotal != want || !strings.EqualFold(obj.Currency, p.cfg.Currency) {
		return domain.WebhookEvent{}, domain.ErrAmountMismatch
	}
	return domain.WebhookEvent{
		Key:         ev.ID,
		PaymentID:   paymentID,
		Outcome:     outcome,
		Amount:      want,
		ProviderRef: obj.ID,
	}, nil
}

func outcomeOf(eventType string, obj session) (domain.ProviderOutcome, bool) {
	switch eventType {
	case "checkout.session.completed":
		if obj.PaymentStatus == payStatusPaid {
			return domain.OutcomePaid, true
		}
		return domain.OutcomePending, true
	case "checkout.session.async_payment_succeeded":
		if obj.PaymentStatus == payStatusPaid {
			return domain.OutcomePaid, true
		}
		return domain.OutcomePending, true
	case "checkout.session.async_payment_failed":
		return domain.OutcomeFailed, true
	case "checkout.session.expired":
		return domain.OutcomeExpired, true
	default:
		return "", false
	}
}
