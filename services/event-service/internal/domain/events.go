package domain

import (
	"math"
	"time"

	"github.com/google/uuid"
)

const (
	ReasonSeatUnavailable = "seat_unavailable"
	ReasonSeatNotFound    = "seat_not_found"
	ReasonEventNotFound   = "event_not_found"
	ReasonEventEnded      = "event_ended"
	ReasonUserCancelled   = "user_cancelled"
	ReasonSalesPaused     = "sales_paused"
	ReasonEventCancelled  = "event_cancelled"
	ReasonAdminCancelled  = "admin_cancelled"
)

type OutboxEvent interface {
	EventID() uuid.UUID
	AggregateID() uuid.UUID
	EventType() string
	AggregateType() string
}

type BookingRequested struct {
	ID              uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	SeatIDs         []uuid.UUID
	RequestedAt     time.Time
}

type BookingConfirmed struct {
	ID              uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	SeatIDs         []uuid.UUID
	OccurredAt      time.Time
}

type BookingCancelled struct {
	ID              uuid.UUID
	BookingID       uuid.UUID
	UserID          uuid.UUID
	TicketedEventID uuid.UUID
	SeatIDs         []uuid.UUID
	Reason          string
	OccurredAt      time.Time
}

type SeatReservedEvent struct {
	ID              uuid.UUID   `json:"event_id"`
	BookingID       uuid.UUID   `json:"booking_id"`
	TicketedEventID uuid.UUID   `json:"ticketed_event_id"`
	SeatIDs         []uuid.UUID `json:"seat_ids"`
	TotalPriceMinor int64       `json:"total_price_minor"`
	ReservedAt      time.Time   `json:"reserved_at"`
}

func TotalPriceMinor(seats []Seat) int64 {
	var total int64
	for _, seat := range seats {
		if seat.PriceMinor > math.MaxInt64-total {
			return math.MaxInt64
		}
		total += seat.PriceMinor
	}
	return total
}

func NewSeatReservedEvent(bookingID, ticketedEventID uuid.UUID, seatIDs []uuid.UUID, totalPriceMinor int64, reservedAt time.Time) SeatReservedEvent {
	return SeatReservedEvent{
		ID:              uuid.New(),
		BookingID:       bookingID,
		TicketedEventID: ticketedEventID,
		SeatIDs:         seatIDs,
		TotalPriceMinor: totalPriceMinor,
		ReservedAt:      reservedAt,
	}
}

func (e SeatReservedEvent) EventID() uuid.UUID     { return e.ID }
func (e SeatReservedEvent) AggregateID() uuid.UUID { return e.BookingID }
func (e SeatReservedEvent) EventType() string      { return "SeatReserved" }
func (e SeatReservedEvent) AggregateType() string  { return "seat_reservation" }

type SeatReservationFailedEvent struct {
	ID              uuid.UUID   `json:"event_id"`
	BookingID       uuid.UUID   `json:"booking_id"`
	TicketedEventID uuid.UUID   `json:"ticketed_event_id"`
	SeatIDs         []uuid.UUID `json:"seat_ids"`
	Reason          string      `json:"reason"`
	FailedAt        time.Time   `json:"failed_at"`
}

func NewSeatReservationFailedEvent(bookingID, ticketedEventID uuid.UUID, seatIDs []uuid.UUID, reason string, failedAt time.Time) SeatReservationFailedEvent {
	return SeatReservationFailedEvent{
		ID:              uuid.New(),
		BookingID:       bookingID,
		TicketedEventID: ticketedEventID,
		SeatIDs:         seatIDs,
		Reason:          reason,
		FailedAt:        failedAt,
	}
}

func (e SeatReservationFailedEvent) EventID() uuid.UUID     { return e.ID }
func (e SeatReservationFailedEvent) AggregateID() uuid.UUID { return e.BookingID }
func (e SeatReservationFailedEvent) EventType() string      { return "SeatReservationFailed" }
func (e SeatReservationFailedEvent) AggregateType() string  { return "seat_reservation" }

type EventCancelledEvent struct {
	ID              uuid.UUID `json:"event_id"`
	TicketedEventID uuid.UUID `json:"ticketed_event_id"`
	Reason          string    `json:"reason"`
	CancelledAt     time.Time `json:"cancelled_at"`
}

func NewEventCancelledEvent(ticketedEventID uuid.UUID, reason string, cancelledAt time.Time) EventCancelledEvent {
	return EventCancelledEvent{
		ID:              uuid.New(),
		TicketedEventID: ticketedEventID,
		Reason:          reason,
		CancelledAt:     cancelledAt,
	}
}

func (e EventCancelledEvent) EventID() uuid.UUID     { return e.ID }
func (e EventCancelledEvent) AggregateID() uuid.UUID { return e.TicketedEventID }
func (e EventCancelledEvent) EventType() string      { return "EventCancelled" }
func (e EventCancelledEvent) AggregateType() string  { return "event" }
