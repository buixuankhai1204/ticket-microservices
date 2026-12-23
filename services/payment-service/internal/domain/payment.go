package domain

import (
	"fmt"
	"time"

	"github.com/google/uuid"
)

type PaymentStatus string

const (
	StatusPayable   PaymentStatus = "payable"
	StatusPending   PaymentStatus = "pending"
	StatusSucceeded PaymentStatus = "succeeded"
	StatusFailed    PaymentStatus = "failed"
	StatusCancelled PaymentStatus = "cancelled"
	StatusExpired   PaymentStatus = "expired"
)

type RefundStatus string

const (
	RefundNone      RefundStatus = "none"
	RefundPending   RefundStatus = "pending"
	RefundRefunding RefundStatus = "refunding"
	RefundRefunded  RefundStatus = "refunded"
	RefundFailed    RefundStatus = "failed"
)

const (
	FailureBookingCancelled    = "booking_cancelled"
	FailureProviderUnavailable = "provider_unavailable"
	FailureSuperseded          = "superseded"
	FailureProviderFailed      = "provider_failed"
	FailureProviderExpired     = "provider_expired"
	FailureNoProviderSession   = "no_provider_session"
	FailureNoTransaction       = "no_transaction"
)

type Payment struct {
	ID                uuid.UUID
	BookingID         uuid.UUID
	UserID            uuid.UUID
	TicketedEventID   uuid.UUID
	AmountMinor       int64
	Currency          string
	Status            PaymentStatus
	Attempt           int
	FailureReason     string
	HoldExpiresAt     *time.Time
	Method            Method
	ProviderRef       string
	SessionExpiresAt  *time.Time
	RefundStatus      RefundStatus
	RefundAttempts    int
	RefundRef         string
	RefundFailure     string
	PaidAt            *time.Time
	ReconcileAttempts int
	ProviderCreatedAt *time.Time

	ProviderTransactionNo string
	CreatedAt             time.Time
	UpdatedAt             time.Time
}

func NewPayable(ev BookingPaymentRequested, now time.Time) (*Payment, error) {
	if ev.AmountMinor <= 0 || ev.Currency == "" || ev.BookingID == uuid.Nil || ev.UserID == uuid.Nil {
		return nil, fmt.Errorf("%w: payable needs a booking, a user, an amount above zero and a currency", ErrInvalidPayment)
	}
	hold := ev.HoldExpiresAt
	return &Payment{
		ID:              uuid.New(),
		BookingID:       ev.BookingID,
		UserID:          ev.UserID,
		TicketedEventID: ev.TicketedEventID,
		AmountMinor:     ev.AmountMinor,
		Currency:        ev.Currency,
		Status:          StatusPayable,
		Attempt:         1,
		HoldExpiresAt:   &hold,
		RefundStatus:    RefundNone,
		CreatedAt:       now,
		UpdatedAt:       now,
	}, nil
}

func NewTombstone(ev BookingCancelled, currency string, now time.Time) (*Payment, error) {
	if ev.BookingID == uuid.Nil || ev.UserID == uuid.Nil || currency == "" {
		return nil, fmt.Errorf("%w: tombstone needs a booking, a user and a currency", ErrInvalidPayment)
	}
	return &Payment{
		ID:              uuid.New(),
		BookingID:       ev.BookingID,
		UserID:          ev.UserID,
		TicketedEventID: ev.TicketedEventID,
		AmountMinor:     0,
		Currency:        currency,
		Status:          StatusCancelled,
		Attempt:         1,
		FailureReason:   FailureBookingCancelled,
		RefundStatus:    RefundNone,
		CreatedAt:       now,
		UpdatedAt:       now,
	}, nil
}

func (p Payment) ProviderQueryDate() time.Time {
	if p.ProviderCreatedAt == nil {
		return time.Time{}
	}
	return *p.ProviderCreatedAt
}

func ParseMethod(raw string) (Method, error) {
	switch Method(raw) {
	case MethodVNPay, MethodCard:
		return Method(raw), nil
	}
	return "", ErrInvalidMethod
}

type CheckoutPlan struct {
	Start     *Payment
	Supersede *Payment
	Insert    *Payment
}

func PlanCheckout(attempts []Payment, userID uuid.UUID, method Method, now time.Time) (CheckoutPlan, error) {
	if len(attempts) == 0 {
		return CheckoutPlan{}, ErrNotFound
	}
	latest := attempts[0]
	for _, a := range attempts {
		if a.UserID != userID {
			return CheckoutPlan{}, ErrNotFound
		}
		if a.Attempt > latest.Attempt {
			latest = a
		}
	}
	var pending *Payment
	for i := range attempts {
		a := attempts[i]
		if a.Status == StatusSucceeded {
			return CheckoutPlan{}, ErrAlreadyPaid
		}
		if a.Status == StatusCancelled && a.FailureReason == FailureBookingCancelled {
			return CheckoutPlan{}, ErrBookingCancelled
		}
		if a.Status == StatusPending {
			pending = &attempts[i]
		}
	}
	if latest.HoldExpiresAt == nil || !now.Before(*latest.HoldExpiresAt) {
		return CheckoutPlan{}, ErrHoldExpired
	}
	hold := *latest.HoldExpiresAt

	if latest.Status == StatusPayable {
		started := latest
		started.Status = StatusPending
		started.Method = method
		started.SessionExpiresAt = &hold
		started.UpdatedAt = now
		return CheckoutPlan{Start: &started}, nil
	}

	next := Payment{
		ID:               uuid.New(),
		BookingID:        latest.BookingID,
		UserID:           latest.UserID,
		TicketedEventID:  latest.TicketedEventID,
		AmountMinor:      latest.AmountMinor,
		Currency:         latest.Currency,
		Status:           StatusPending,
		Attempt:          latest.Attempt + 1,
		HoldExpiresAt:    &hold,
		Method:           method,
		SessionExpiresAt: &hold,
		RefundStatus:     RefundNone,
		CreatedAt:        now,
		UpdatedAt:        now,
	}
	return CheckoutPlan{Supersede: pending, Insert: &next}, nil
}
