package domain

import (
	"context"
	"errors"
	"net/url"
	"time"

	"github.com/google/uuid"
)

type Method string

const (
	MethodVNPay Method = "vnpay"
	MethodCard  Method = "card"
)

type ProviderOutcome string

const (
	OutcomePaid    ProviderOutcome = "paid"
	OutcomeFailed  ProviderOutcome = "failed"
	OutcomeExpired ProviderOutcome = "expired"
	OutcomePending ProviderOutcome = "pending"

	OutcomeNoTransaction ProviderOutcome = "no_transaction"
)

var (
	ErrInvalidSignature = errors.New("invalid webhook signature")
	ErrUnknownPayment   = errors.New("webhook names an unknown payment")
	ErrAmountMismatch   = errors.New("webhook amount differs from the payment amount")
	ErrMalformedWebhook = errors.New("malformed webhook")
	ErrNotConfigured    = errors.New("payment provider is not configured")
	ErrNotSupported     = errors.New("payment provider does not support this operation")
	ErrSessionCompleted = errors.New("payment session already completed and cannot be expired")
)

type ProviderError struct {
	Transient bool
	Reason    string
}

func (e *ProviderError) Error() string {
	if e.Transient {
		return "provider transient failure: " + e.Reason
	}
	return "provider permanent failure: " + e.Reason
}

func IsTransientProviderError(err error) bool {
	var pe *ProviderError
	return errors.As(err, &pe) && pe.Transient
}

type SessionRequest struct {
	PaymentID   uuid.UUID
	BookingID   uuid.UUID
	Amount      int64
	Currency    string
	Description string
	ReturnURL   string
	ClientIP    string
	ExpiresAt   time.Time
}

type Session struct {
	RedirectURL string
	ProviderRef string
	ExpiresAt   time.Time
	CreatedAt   time.Time
}

type WebhookRequest struct {
	Query  url.Values
	Header map[string][]string
	Body   []byte
}

type AmountLookup func(paymentID uuid.UUID) (amount int64, found bool)

type WebhookEvent struct {
	Key           string
	PaymentID     uuid.UUID
	Outcome       ProviderOutcome
	Amount        int64
	ProviderRef   string
	TransactionNo string
}

type ProviderStatus struct {
	Outcome       ProviderOutcome
	TransactionNo string
}

type StatusQuery struct {
	PaymentID   uuid.UUID
	ProviderRef string
	CreatedAt   time.Time
}

type RefundRequest struct {
	PaymentID     uuid.UUID
	ProviderRef   string
	TransactionNo string
	Amount        int64
	CreatedAt     time.Time
	Reason        string
}

type PaymentProvider interface {
	CreateSession(ctx context.Context, req SessionRequest) (Session, error)
	ExpireSession(ctx context.Context, providerRef string) error
	ParseWebhook(req WebhookRequest, amountOf AmountLookup) (WebhookEvent, error)
	QueryStatus(ctx context.Context, q StatusQuery) (ProviderStatus, error)
	Refund(ctx context.Context, req RefundRequest) (refundRef string, err error)
}

type ProviderRegistry interface {
	For(method Method) (PaymentProvider, error)
}
