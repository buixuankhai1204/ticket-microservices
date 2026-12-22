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
