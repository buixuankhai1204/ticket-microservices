package kafka

import (
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func BookingPaymentRequestedSpec(record Recorder[domain.BookingPaymentRequested]) EventSpec[domain.BookingPaymentRequested] {
	return EventSpec[domain.BookingPaymentRequested]{
		Group:      "payment-service-BookingPaymentRequested",
		EventType:  "BookingPaymentRequested",
		Component:  "booking_payment_requested_consumer",
		SuccessMsg: "payable attempt recorded",
		Parse:      ParseBookingPaymentRequested,
		LogFields: func(ev domain.BookingPaymentRequested) []any {
			return []any{"event_id", ev.EventID.String(), "booking_id", ev.BookingID.String()}
		},
		Record: record,
	}
}

func BookingCancelledSpec(record Recorder[domain.BookingCancelled]) EventSpec[domain.BookingCancelled] {
	return EventSpec[domain.BookingCancelled]{
		Group:      "payment-service-BookingCancelled",
		EventType:  "BookingCancelled",
		Component:  "booking_cancelled_consumer",
		SuccessMsg: "booking attempts cancelled",
		Parse:      ParseBookingCancelled,
		LogFields: func(ev domain.BookingCancelled) []any {
			return []any{"event_id", ev.EventID.String(), "booking_id", ev.BookingID.String()}
		},
		Record: record,
	}
}

func WithGroupSuffix[E any](spec EventSpec[E], suffix string) EventSpec[E] {
	spec.Group += suffix
	return spec
}

type bookingPaymentRequestedWire struct {
	EventID         string `json:"event_id"`
	BookingID       string `json:"booking_id"`
	UserID          string `json:"user_id"`
	TicketedEventID string `json:"ticketed_event_id"`
	AmountMinor     int64  `json:"amount_minor"`
	Currency        string `json:"currency"`
	HoldExpiresAt   string `json:"hold_expires_at"`
	OccurredAt      string `json:"occurred_at"`
}

type bookingCancelledWire struct {
	EventID         string `json:"event_id"`
	BookingID       string `json:"booking_id"`
	UserID          string `json:"user_id"`
	TicketedEventID string `json:"ticketed_event_id"`
	OccurredAt      string `json:"occurred_at"`
}

func ParseBookingPaymentRequested(b []byte) (domain.BookingPaymentRequested, error) {
	var w bookingPaymentRequestedWire
	if err := json.Unmarshal(b, &w); err != nil {
		return domain.BookingPaymentRequested{}, fmt.Errorf("unmarshal BookingPaymentRequested: %w", err)
	}
	ids, err := parseUUIDs(map[string]string{
		"event_id": w.EventID, "booking_id": w.BookingID, "user_id": w.UserID, "ticketed_event_id": w.TicketedEventID,
	})
	if err != nil {
		return domain.BookingPaymentRequested{}, err
	}
	if !isCurrencyCode(w.Currency) {
		return domain.BookingPaymentRequested{}, fmt.Errorf("bad currency %q", truncate(w.Currency))
	}
	hold, err := parseRFC3339("hold_expires_at", w.HoldExpiresAt)
	if err != nil {
		return domain.BookingPaymentRequested{}, err
	}
	occurred, err := parseRFC3339("occurred_at", w.OccurredAt)
	if err != nil {
		return domain.BookingPaymentRequested{}, err
	}
	return domain.BookingPaymentRequested{
		EventID:         ids["event_id"],
		BookingID:       ids["booking_id"],
		UserID:          ids["user_id"],
		TicketedEventID: ids["ticketed_event_id"],
		AmountMinor:     w.AmountMinor,
		Currency:        w.Currency,
		HoldExpiresAt:   hold,
		OccurredAt:      occurred,
	}, nil
}

func ParseBookingCancelled(b []byte) (domain.BookingCancelled, error) {
	var w bookingCancelledWire
	if err := json.Unmarshal(b, &w); err != nil {
		return domain.BookingCancelled{}, fmt.Errorf("unmarshal BookingCancelled: %w", err)
	}
	ids, err := parseUUIDs(map[string]string{
		"event_id": w.EventID, "booking_id": w.BookingID, "user_id": w.UserID, "ticketed_event_id": w.TicketedEventID,
	})
	if err != nil {
		return domain.BookingCancelled{}, err
	}
	occurred, err := parseRFC3339("occurred_at", w.OccurredAt)
	if err != nil {
		return domain.BookingCancelled{}, err
	}
	return domain.BookingCancelled{
		EventID:         ids["event_id"],
		BookingID:       ids["booking_id"],
		UserID:          ids["user_id"],
		TicketedEventID: ids["ticketed_event_id"],
		OccurredAt:      occurred,
	}, nil
}

func parseUUIDs(fields map[string]string) (map[string]uuid.UUID, error) {
	out := make(map[string]uuid.UUID, len(fields))
	for name, s := range fields {
		id, err := uuid.Parse(s)
		if err != nil {
			return nil, fmt.Errorf("bad %s %q: %w", name, truncate(s), err)
		}
		out[name] = id
	}
	return out, nil
}

func parseRFC3339(field, s string) (time.Time, error) {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}, fmt.Errorf("bad %s %q: %w", field, truncate(s), err)
	}
	return t, nil
}

func isCurrencyCode(s string) bool {
	if len(s) != 3 {
		return false
	}
	for i := 0; i < 3; i++ {
		if s[i] < 'A' || s[i] > 'Z' {
			return false
		}
	}
	return true
}

func truncate(s string) string {
	r := []rune(s)
	if len(r) > 64 {
		return string(r[:64])
	}
	return s
}
