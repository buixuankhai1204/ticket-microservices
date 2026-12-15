package domain_test

import (
	"encoding/json"
	"math"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

func TestSeatReservationOutcomesAreRoutedByBookingAndPublishedWithTheAgreedFields(t *testing.T) {
	bookingID, eventID, seatID := uuid.New(), uuid.New(), uuid.New()
	at := time.Date(2030, 1, 2, 3, 4, 5, 0, time.UTC)

	reserved := domain.NewSeatReservedEvent(bookingID, eventID, []uuid.UUID{seatID}, 12550, at)
	failed := domain.NewSeatReservationFailedEvent(bookingID, eventID, []uuid.UUID{seatID}, domain.ReasonSeatUnavailable, at)

	tests := []struct {
		name      string
		event     domain.OutboxEvent
		eventType string
		wantKeys  map[string]any
	}{
		{"reserved", reserved, "SeatReserved", map[string]any{
			"event_id": reserved.ID.String(), "booking_id": bookingID.String(), "ticketed_event_id": eventID.String(),
			"seat_ids": []any{seatID.String()}, "total_price_minor": 12550, "reserved_at": "2030-01-02T03:04:05Z",
		}},
		{"failed", failed, "SeatReservationFailed", map[string]any{
			"event_id": failed.ID.String(), "booking_id": bookingID.String(), "ticketed_event_id": eventID.String(),
			"seat_ids": []any{seatID.String()}, "reason": "seat_unavailable", "failed_at": "2030-01-02T03:04:05Z",
		}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if tc.event.EventType() != tc.eventType || tc.event.AggregateType() != "seat_reservation" {
				t.Fatalf("type = %s on %s, want %s on seat_reservation", tc.event.EventType(), tc.event.AggregateType(), tc.eventType)
			}
			if tc.event.AggregateID() != bookingID {
				t.Fatalf("aggregate id = %s, want the booking id so one booking's events stay in order", tc.event.AggregateID())
			}
			raw, err := json.Marshal(tc.event)
			if err != nil {
				t.Fatal(err)
			}
			var got map[string]any
			if err := json.Unmarshal(raw, &got); err != nil {
				t.Fatal(err)
			}
			want, _ := json.Marshal(tc.wantKeys)
			gotRaw, _ := json.Marshal(got)
			if string(want) != string(gotRaw) {
				t.Fatalf("payload = %s, want %s", gotRaw, want)
			}
		})
	}
}

func TestAnEventCancellationIsKeyedByTheTicketedEventAndCarriesTheFieldsItsConsumersRead(t *testing.T) {
	eventID := uuid.New()
	cancelled := domain.NewEventCancelledEvent(eventID, "Venue flooded", time.Date(2030, 1, 2, 3, 4, 5, 0, time.UTC))

	raw, err := json.Marshal(cancelled)

	want := `{"event_id":"` + cancelled.ID.String() + `","ticketed_event_id":"` + eventID.String() +
		`","reason":"Venue flooded","cancelled_at":"2030-01-02T03:04:05Z"}`
	if err != nil || string(raw) != want {
		t.Fatalf("payload = %s, %v, want %s", raw, err, want)
	}
	if cancelled.EventType() != "EventCancelled" || cancelled.AggregateType() != "event" || cancelled.AggregateID() != eventID {
		t.Fatalf("routed as %s on %s keyed %s, want EventCancelled on event keyed by the ticketed event",
			cancelled.EventType(), cancelled.AggregateType(), cancelled.AggregateID())
	}
}

func TestAReschedulingIsKeyedByTheTicketedEventAndCarriesBothSetsOfDates(t *testing.T) {
	at := func(day, hour int) time.Time { return time.Date(2031, 5, day, hour, 0, 0, 0, time.UTC) }
	elsewhere := time.FixedZone("UTC+7", 7*60*60)
	moved := domain.Event{ID: uuid.New(), Name: "Gala", Venue: "Hall", StartsAt: at(2, 20).In(elsewhere), EndsAt: at(2, 23)}
	rescheduled := domain.NewEventRescheduledEvent(moved, at(1, 19).In(elsewhere), at(1, 22), at(1, 9))

	raw, err := json.Marshal(rescheduled)

	want := `{"event_id":"` + rescheduled.ID.String() + `","ticketed_event_id":"` + moved.ID.String() +
		`","name":"Gala","venue":"Hall","old_starts_at":"2031-05-01T19:00:00Z","old_ends_at":"2031-05-01T22:00:00Z",` +
		`"new_starts_at":"2031-05-02T20:00:00Z","new_ends_at":"2031-05-02T23:00:00Z","rescheduled_at":"2031-05-01T09:00:00Z"}`
	if err != nil || string(raw) != want {
		t.Fatalf("payload = %s, %v, want %s", raw, err, want)
	}
	if rescheduled.EventType() != "EventRescheduled" || rescheduled.AggregateType() != "event" || rescheduled.AggregateID() != moved.ID {
		t.Fatalf("routed as %s on %s keyed %s, want EventRescheduled on event keyed by the ticketed event",
			rescheduled.EventType(), rescheduled.AggregateType(), rescheduled.AggregateID())
	}
}

func TestASeatTotalTooLargeToHoldStaysAtTheMaximumInsteadOfTurningNegative(t *testing.T) {
	seats := []domain.Seat{{PriceMinor: math.MaxInt64 - 1}, {PriceMinor: 2}, {PriceMinor: 5}}

	if got := domain.TotalPriceMinor(seats); got != math.MaxInt64 {
		t.Fatalf("total = %d, want %d", got, int64(math.MaxInt64))
	}
}
