package domain

import (
	"time"

	"github.com/google/uuid"
)

type BookingPaymentRequested struct {
	EventID         uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	AmountMinor     int64
	Currency        string
	HoldExpiresAt   time.Time
	OccurredAt      time.Time
}

type BookingCancelled struct {
	EventID         uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	OccurredAt      time.Time
}

const (
	AggregateTypePayment    = "payment"
	EventTypePaymentSuccess = "PaymentSucceeded"
)

type OutboxEvent interface {
	EventID() uuid.UUID
	AggregateID() uuid.UUID
	EventType() string
	AggregateType() string
}

type PaymentSucceeded struct {
	ID          uuid.UUID `json:"event_id"`
	PaymentID   uuid.UUID `json:"payment_id"`
	BookingID   uuid.UUID `json:"booking_id"`
	UserID      uuid.UUID `json:"user_id"`
	AmountMinor int64     `json:"amount_minor"`
	Currency    string    `json:"currency"`
	Method      string    `json:"method"`
	OccurredAt  time.Time `json:"occurred_at"`
}

func NewPaymentSucceeded(p Payment, now time.Time) PaymentSucceeded {
	return PaymentSucceeded{
		ID:          uuid.New(),
		PaymentID:   p.ID,
		BookingID:   p.BookingID,
		UserID:      p.UserID,
		AmountMinor: p.AmountMinor,
		Currency:    p.Currency,
		Method:      string(p.Method),
		OccurredAt:  now,
	}
}

func (e PaymentSucceeded) EventID() uuid.UUID     { return e.ID }
func (e PaymentSucceeded) AggregateID() uuid.UUID { return e.BookingID }
func (e PaymentSucceeded) EventType() string      { return EventTypePaymentSuccess }
func (e PaymentSucceeded) AggregateType() string  { return AggregateTypePayment }
