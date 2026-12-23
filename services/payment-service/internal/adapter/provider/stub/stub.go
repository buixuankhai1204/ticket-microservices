package stub

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/url"
	"strings"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

const (
	PagePath   = "/api/v1/payment-webhooks/stub/"
	SubmitPath = "/api/v1/payment-webhooks/stub"

	OutcomeSucceed = "succeed"
	OutcomeFail    = "fail"
	OutcomeExpire  = "expire"

	RefundTransient = "transient"
	RefundPermanent = "permanent"

	QueryPaid        = "paid"
	QueryFailed      = "failed"
	QueryUnreachable = "unreachable"
)

var Outcomes = []string{OutcomeSucceed, OutcomeFail, OutcomeExpire}

type Config struct {
	Secret     string
	PublicURL  string
	FailCreate bool
	RefundMode string
	QueryMode  string
}

type Provider struct {
	cfg Config
}

func New(cfg Config) *Provider {
	return &Provider{cfg: cfg}
}

func (p *Provider) Sign(paymentID uuid.UUID, outcome string) string {
	mac := hmac.New(sha256.New, []byte(p.cfg.Secret))
	mac.Write([]byte(paymentID.String() + "." + outcome))
	return hex.EncodeToString(mac.Sum(nil))
}

func (p *Provider) CreateSession(_ context.Context, req domain.SessionRequest) (domain.Session, error) {
	if p.cfg.FailCreate {
		return domain.Session{}, &domain.ProviderError{Transient: true, Reason: "stub forced create failure"}
	}
	return domain.Session{
		RedirectURL: strings.TrimRight(p.cfg.PublicURL, "/") + PagePath + req.PaymentID.String(),
		ProviderRef: req.PaymentID.String(),
		ExpiresAt:   req.ExpiresAt,
	}, nil
}

func (p *Provider) ExpireSession(context.Context, string) error {
	return nil
}

type submission struct {
	PaymentID string `json:"payment_id"`
	Outcome   string `json:"outcome"`
	Signature string `json:"signature"`
}

func parseSubmission(body []byte) (submission, bool) {
	trimmed := strings.TrimSpace(string(body))
	if strings.HasPrefix(trimmed, "{") {
		var s submission
		return s, json.Unmarshal(body, &s) == nil
	}
	v, err := url.ParseQuery(trimmed)
	if err != nil {
		return submission{}, false
	}
	return submission{PaymentID: v.Get("payment_id"), Outcome: v.Get("outcome"), Signature: v.Get("signature")}, true
}

func (p *Provider) ParseWebhook(req domain.WebhookRequest, amountOf domain.AmountLookup) (domain.WebhookEvent, error) {
	if p.cfg.Secret == "" {
		return domain.WebhookEvent{}, domain.ErrNotConfigured
	}
	s, ok := parseSubmission(req.Body)
	if !ok {
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	id, err := uuid.Parse(s.PaymentID)
	if err != nil {
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	want, err := hex.DecodeString(p.Sign(id, s.Outcome))
	if err != nil {
		return domain.WebhookEvent{}, domain.ErrInvalidSignature
	}
	got, err := hex.DecodeString(s.Signature)
	if err != nil || !hmac.Equal(want, got) {
		return domain.WebhookEvent{}, domain.ErrInvalidSignature
	}
	var outcome domain.ProviderOutcome
	switch s.Outcome {
	case OutcomeSucceed:
		outcome = domain.OutcomePaid
	case OutcomeFail:
		outcome = domain.OutcomeFailed
	case OutcomeExpire:
		outcome = domain.OutcomeExpired
	default:
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	amount, found := amountOf(id)
	if !found {
		return domain.WebhookEvent{}, domain.ErrUnknownPayment
	}
	return domain.WebhookEvent{
		Key:         "stub:" + id.String() + ":" + s.Outcome,
		PaymentID:   id,
		Outcome:     outcome,
		Amount:      amount,
		ProviderRef: id.String(),
	}, nil
}

func (p *Provider) QueryStatus(context.Context, domain.StatusQuery) (domain.ProviderStatus, error) {
	switch p.cfg.QueryMode {
	case QueryPaid:
		return domain.ProviderStatus{Outcome: domain.OutcomePaid}, nil
	case QueryFailed:
		return domain.ProviderStatus{Outcome: domain.OutcomeFailed}, nil
	case QueryUnreachable:
		return domain.ProviderStatus{}, &domain.ProviderError{Transient: true, Reason: "stub provider unreachable"}
	}
	return domain.ProviderStatus{Outcome: domain.OutcomeExpired}, nil
}

func (p *Provider) Refund(_ context.Context, req domain.RefundRequest) (string, error) {
	switch p.cfg.RefundMode {
	case RefundTransient:
		return "", &domain.ProviderError{Transient: true, Reason: "stub forced refund 503"}
	case RefundPermanent:
		return "", &domain.ProviderError{Reason: "stub forced refund rejection"}
	}
	return "stub-refund-" + req.PaymentID.String(), nil
}
