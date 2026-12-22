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

const FailureBookingCancelled = "booking_cancelled"

type Payment struct {
	ID              uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	AmountMinor     int64
	Currency        string
	Status          PaymentStatus
	Attempt         int
	FailureReason   string
	HoldExpiresAt   *time.Time
	RefundStatus    RefundStatus
	CreatedAt       time.Time
	UpdatedAt       time.Time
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
