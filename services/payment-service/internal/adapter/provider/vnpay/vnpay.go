package vnpay

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

const (
	DefaultPayURL = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html"
	DefaultAPIURL = "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction"

	version        = "2.1.0"
	timeLayout     = "20060102150405"
	successCode    = "00"
	notFoundCode   = "91"
	duplicateCode  = "94"
	systemErrCode  = "99"
	amountFactor   = 100
	secureHashKey  = "vnp_SecureHash"
	secureHashType = "vnp_SecureHashType"
)

var vnLocation = time.FixedZone("ICT", 7*60*60)

type Config struct {
	TmnCode    string
	HashSecret string
	PayURL     string
	APIURL     string
	ReturnURL  string
	HTTP       httpx.Options
	Now        func() time.Time
}

type Provider struct {
	cfg    Config
	client *httpx.Client
}

func New(cfg Config) *Provider {
	if cfg.PayURL == "" {
		cfg.PayURL = DefaultPayURL
	}
	if cfg.APIURL == "" {
		cfg.APIURL = DefaultAPIURL
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	return &Provider{cfg: cfg, client: httpx.New(cfg.HTTP)}
}

func (p *Provider) configured() bool {
	return p.cfg.HashSecret != "" && p.cfg.TmnCode != ""
}

func HMACSHA512(secret, data string) string {
	mac := hmac.New(sha512.New, []byte(secret))
	mac.Write([]byte(data))
	return hex.EncodeToString(mac.Sum(nil))
}

func (p *Provider) sign(data string) string {
	return HMACSHA512(p.cfg.HashSecret, data)
}

func (p *Provider) signatureMatches(data, given string) bool {
	want, err := hex.DecodeString(p.sign(data))
	if err != nil {
		return false
	}
	got, err := hex.DecodeString(strings.ToLower(given))
	if err != nil {
		return false
	}
	return hmac.Equal(want, got)
}

func canonical(values url.Values) string {
	keys := make([]string, 0, len(values))
	for k, v := range values {
		if len(v) > 0 && v[0] != "" {
			keys = append(keys, k)
		}
	}
	sort.Strings(keys)
	var b strings.Builder
	for i, k := range keys {
		if i > 0 {
			b.WriteByte('&')
		}
		b.WriteString(url.QueryEscape(k))
		b.WriteByte('=')
		b.WriteString(url.QueryEscape(values.Get(k)))
	}
	return b.String()
}

func (p *Provider) CreateSession(_ context.Context, req domain.SessionRequest) (domain.Session, error) {
	if !p.configured() {
		return domain.Session{}, domain.ErrNotConfigured
	}
	now := p.cfg.Now()
	returnURL := req.ReturnURL
	if returnURL == "" {
		returnURL = p.cfg.ReturnURL
	}
	ip := req.ClientIP
	if ip == "" {
		ip = "127.0.0.1"
	}
	v := url.Values{}
	v.Set("vnp_Version", version)
	v.Set("vnp_Command", "pay")
	v.Set("vnp_TmnCode", p.cfg.TmnCode)
	v.Set("vnp_Amount", strconv.FormatInt(req.Amount*amountFactor, 10))
	v.Set("vnp_CurrCode", "VND")
	v.Set("vnp_TxnRef", req.PaymentID.String())
	v.Set("vnp_OrderInfo", orderInfo(req))
	v.Set("vnp_OrderType", "other")
	v.Set("vnp_Locale", "vn")
	v.Set("vnp_ReturnUrl", returnURL)
	v.Set("vnp_IpAddr", ip)
	v.Set("vnp_CreateDate", now.In(vnLocation).Format(timeLayout))
	v.Set("vnp_ExpireDate", req.ExpiresAt.In(vnLocation).Format(timeLayout))

	query := canonical(v)
	redirect := p.cfg.PayURL + "?" + query + "&" + secureHashKey + "=" + p.sign(query)
	return domain.Session{RedirectURL: redirect, ProviderRef: req.PaymentID.String(), ExpiresAt: req.ExpiresAt, CreatedAt: now}, nil
}

func orderInfo(req domain.SessionRequest) string {
	if req.Description != "" {
		return req.Description
	}
	return "Booking " + req.BookingID.String()
}

func (p *Provider) ExpireSession(context.Context, string) error {
	if !p.configured() {
		return domain.ErrNotConfigured
	}
	return domain.ErrNotSupported
}

func (p *Provider) ParseWebhook(req domain.WebhookRequest, amountOf domain.AmountLookup) (domain.WebhookEvent, error) {
	if !p.configured() {
		return domain.WebhookEvent{}, domain.ErrNotConfigured
	}
	given := req.Query.Get(secureHashKey)
	if given == "" {
		return domain.WebhookEvent{}, domain.ErrInvalidSignature
	}
	signed := url.Values{}
	for k, v := range req.Query {
		if k == secureHashKey || k == secureHashType || len(v) == 0 {
			continue
		}
		signed[k] = v
	}
	if !p.signatureMatches(canonical(signed), given) {
		return domain.WebhookEvent{}, domain.ErrInvalidSignature
	}

	paymentID, err := uuid.Parse(req.Query.Get("vnp_TxnRef"))
	if err != nil {
		return domain.WebhookEvent{}, domain.ErrUnknownPayment
	}
	paid, err := strconv.ParseInt(req.Query.Get("vnp_Amount"), 10, 64)
	if err != nil || paid%amountFactor != 0 {
		return domain.WebhookEvent{}, domain.ErrMalformedWebhook
	}
	want, found := amountOf(paymentID)
	if !found {
		return domain.WebhookEvent{}, domain.ErrUnknownPayment
	}
	if paid/amountFactor != want {
		return domain.WebhookEvent{}, domain.ErrAmountMismatch
	}

	txnNo := req.Query.Get("vnp_TransactionNo")
	outcome := domain.OutcomeFailed
	if req.Query.Get("vnp_ResponseCode") == successCode && req.Query.Get("vnp_TransactionStatus") == successCode {
		outcome = domain.OutcomePaid
	}
	return domain.WebhookEvent{
		Key:           paymentID.String() + ":" + txnNo,
		PaymentID:     paymentID,
		Outcome:       outcome,
		Amount:        want,
		ProviderRef:   txnNo,
		TransactionNo: transactionNo(txnNo),
	}, nil
}

type apiResponse struct {
	ResponseID        string `json:"vnp_ResponseId"`
	Command           string `json:"vnp_Command"`
	ResponseCode      string `json:"vnp_ResponseCode"`
	Message           string `json:"vnp_Message"`
	TmnCode           string `json:"vnp_TmnCode"`
	TxnRef            string `json:"vnp_TxnRef"`
	Amount            string `json:"vnp_Amount"`
	BankCode          string `json:"vnp_BankCode"`
	PayDate           string `json:"vnp_PayDate"`
	TransactionNo     string `json:"vnp_TransactionNo"`
	TransactionType   string `json:"vnp_TransactionType"`
	TransactionStatus string `json:"vnp_TransactionStatus"`
	OrderInfo         string `json:"vnp_OrderInfo"`
	PromotionCode     string `json:"vnp_PromotionCode"`
	PromotionAmount   string `json:"vnp_PromotionAmount"`
	SecureHash        string `json:"vnp_SecureHash"`
}

func (r apiResponse) signedData(sep string) string {
	return strings.Join([]string{
		r.ResponseID, r.Command, r.ResponseCode, r.Message, r.TmnCode, r.TxnRef, r.Amount, r.BankCode,
		r.PayDate, r.TransactionNo, r.TransactionType, r.TransactionStatus, r.OrderInfo, r.PromotionCode, r.PromotionAmount,
	}, sep)
}

func (p *Provider) call(ctx context.Context, payload map[string]string, hashFields []string) (apiResponse, error) {
	parts := make([]string, len(hashFields))
	for i, f := range hashFields {
		parts[i] = payload[f]
	}
	payload[secureHashKey] = p.sign(strings.Join(parts, "|"))
	body, err := json.Marshal(payload)
	if err != nil {
		return apiResponse{}, &domain.ProviderError{Reason: "encode request"}
	}
	res, err := p.client.Do(ctx, http.MethodPost, p.cfg.APIURL, map[string]string{"Content-Type": "application/json"}, body)
	if err != nil {
		return apiResponse{}, err
	}
	var out apiResponse
	if err := json.Unmarshal(res.Body, &out); err != nil {
		return apiResponse{}, &domain.ProviderError{Reason: "malformed response"}
	}
	if !p.signatureMatches(out.signedData("|"), out.SecureHash) {
		return apiResponse{}, &domain.ProviderError{Reason: "response signature mismatch"}
	}
	return out, nil
}

func (p *Provider) queryTransaction(ctx context.Context, q domain.StatusQuery) (apiResponse, error) {
	now := p.cfg.Now().In(vnLocation).Format(timeLayout)
	payload := map[string]string{
		"vnp_RequestId":       strings.ReplaceAll(uuid.NewString(), "-", ""),
		"vnp_Version":         version,
		"vnp_Command":         "querydr",
		"vnp_TmnCode":         p.cfg.TmnCode,
		"vnp_TxnRef":          q.PaymentID.String(),
		"vnp_OrderInfo":       "Query " + q.PaymentID.String(),
		"vnp_TransactionDate": q.CreatedAt.In(vnLocation).Format(timeLayout),
		"vnp_CreateDate":      now,
		"vnp_IpAddr":          "127.0.0.1",
	}
	return p.call(ctx, payload, []string{
		"vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TxnRef",
		"vnp_TransactionDate", "vnp_CreateDate", "vnp_IpAddr", "vnp_OrderInfo",
	})
}

func transactionNo(raw string) string {
	if raw == "0" {
		return ""
	}
	return raw
}

func (p *Provider) QueryStatus(ctx context.Context, q domain.StatusQuery) (domain.ProviderStatus, error) {
	none := domain.ProviderStatus{}
	if !p.configured() {
		return none, domain.ErrNotConfigured
	}
	if q.CreatedAt.IsZero() {
		return none, &domain.ProviderError{Reason: "the signed create date was not stored, the query would have to guess it"}
	}
	out, err := p.queryTransaction(ctx, q)
	if err != nil {
		return none, err
	}
	switch out.ResponseCode {
	case successCode:
	case notFoundCode:
		return domain.ProviderStatus{Outcome: domain.OutcomeNoTransaction}, nil
	case systemErrCode:
		return none, &domain.ProviderError{Transient: true, Reason: "provider system error"}
	default:
		return none, &domain.ProviderError{Reason: "query rejected with code " + out.ResponseCode}
	}
	switch out.TransactionStatus {
	case "00":
		return domain.ProviderStatus{Outcome: domain.OutcomePaid, TransactionNo: transactionNo(out.TransactionNo)}, nil
	case "02":
		return domain.ProviderStatus{Outcome: domain.OutcomeFailed}, nil
	case "01", "05", "06":
		return domain.ProviderStatus{Outcome: domain.OutcomePending}, nil
	default:
		return none, &domain.ProviderError{Transient: true, Reason: "unmapped transaction status " + out.TransactionStatus}
	}
}

func (p *Provider) Refund(ctx context.Context, req domain.RefundRequest) (string, error) {
	if !p.configured() {
		return "", domain.ErrNotConfigured
	}
	if req.CreatedAt.IsZero() {
		return "", &domain.ProviderError{Reason: "the signed create date was not stored, the refund would have to guess it"}
	}
	now := p.cfg.Now().In(vnLocation).Format(timeLayout)
	payload := map[string]string{
		"vnp_RequestId":       requestID(req.PaymentID, "r"),
		"vnp_Version":         version,
		"vnp_Command":         "refund",
		"vnp_TmnCode":         p.cfg.TmnCode,
		"vnp_TransactionType": "02",
		"vnp_TxnRef":          req.PaymentID.String(),
		"vnp_Amount":          strconv.FormatInt(req.Amount*amountFactor, 10),
		"vnp_TransactionDate": req.CreatedAt.In(vnLocation).Format(timeLayout),
		"vnp_CreateBy":        "payment-service",
		"vnp_CreateDate":      now,
		"vnp_IpAddr":          "127.0.0.1",
		"vnp_OrderInfo":       "Refund " + req.PaymentID.String(),
	}
	if req.TransactionNo != "" {
		payload["vnp_TransactionNo"] = req.TransactionNo
	}
	out, err := p.call(ctx, payload, []string{
		"vnp_RequestId", "vnp_Version", "vnp_Command", "vnp_TmnCode", "vnp_TransactionType", "vnp_TxnRef",
		"vnp_Amount", "vnp_TransactionNo", "vnp_TransactionDate", "vnp_CreateBy", "vnp_CreateDate", "vnp_IpAddr", "vnp_OrderInfo",
	})
	if err != nil {
		return "", err
	}
	switch out.ResponseCode {
	case successCode:
		return refundRef(out), nil
	case duplicateCode:
		return "", &domain.ProviderError{Transient: true, Reason: "duplicate refund request, outcome unknown, needs manual confirmation"}
	case systemErrCode:
		return "", &domain.ProviderError{Transient: true, Reason: "provider system error"}
	default:
		return "", &domain.ProviderError{Reason: "refund rejected with code " + out.ResponseCode}
	}
}

func refundRef(out apiResponse) string {
	if out.TransactionNo != "" {
		return out.TransactionNo
	}
	return out.ResponseID
}

func requestID(id uuid.UUID, kind string) string {
	return strings.ReplaceAll(id.String(), "-", "")[:31] + kind
}
