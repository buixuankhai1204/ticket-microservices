package domain_test

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

func price(v int64) *int64 { return &v }

func window() (time.Time, time.Time) {
	start := time.Date(2030, 6, 1, 19, 0, 0, 0, time.UTC)
	return start, start.Add(3 * time.Hour)
}

func TestAnEventNeedsANameAVenueAndAPositiveDuration(t *testing.T) {
	start, end := window()
	tests := []struct {
		name    string
		evName  string
		venue   string
		start   time.Time
		end     time.Time
		wantErr error
	}{
		{"valid", "Gala", "Grand Hall", start, end, nil},
		{"blank name", "   ", "Grand Hall", start, end, domain.ErrInvalidEvent},
		{"blank venue", "Gala", "", start, end, domain.ErrInvalidEvent},
		{"ends before it starts", "Gala", "Grand Hall", end, start, domain.ErrInvalidEvent},
		{"ends the moment it starts", "Gala", "Grand Hall", start, start, domain.ErrInvalidEvent},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			event, err := domain.NewEvent(tc.evName, "", tc.venue, tc.start, tc.end, "")

			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if tc.wantErr == nil && (event.ID == uuid.Nil || event.ID.Version() != 4) {
				t.Fatalf("ID = %s, want a generated v4 UUID", event.ID)
			}
			if tc.wantErr != nil && event != nil {
				t.Fatalf("event = %+v, want nil on error", event)
			}
		})
	}
}

func TestANewEventStartsOnSaleUnlessItIsADraftAndCanStartInNoOtherStatus(t *testing.T) {
	start, end := window()
	tests := []struct {
		requested domain.EventStatus
		want      domain.EventStatus
		wantErr   error
	}{
		{"", domain.EventOnSale, nil},
		{domain.EventOnSale, domain.EventOnSale, nil},
		{domain.EventDraft, domain.EventDraft, nil},
		{domain.EventPaused, "", domain.ErrInvalidEventStatus},
		{domain.EventCancelled, "", domain.ErrInvalidEventStatus},
		{"live", "", domain.ErrInvalidEventStatus},
	}
	for _, tc := range tests {
		t.Run(string(tc.requested), func(t *testing.T) {
			event, err := domain.NewEvent("Gala", "", "Hall", start, end, tc.requested)

			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if tc.wantErr == nil && (event.Status != tc.want || !event.IsPubliclyVisible() == (tc.want != domain.EventDraft)) {
				t.Fatalf("status = %q, publicly visible %v, want %q", event.Status, event.IsPubliclyVisible(), tc.want)
			}
		})
	}
}

func TestALayoutExpandsIntoOneSeatPerPositionMinusRemovalsWithPriceOverrides(t *testing.T) {
	start, end := window()
	layout := domain.LayoutSpec{
		Sections: []domain.SectionSpec{
			{Name: "Floor", Rows: 4, SeatsPerRow: 5, PriceMinor: 8000},
			{Name: "Balcony", Rows: 2, SeatsPerRow: 3, PriceMinor: 5000},
		},
		Exceptions: []domain.SeatException{
			{Section: "Floor", Row: "1", Number: "1", Remove: true},
			{Section: "Floor", Row: "2", Number: "2", PriceMinor: price(12000)},
		},
	}

	event, seats, err := domain.NewEventWithSeats("Gala", "", "Grand Hall", start, end, "", layout)

	if err != nil {
		t.Fatalf("NewEventWithSeats: %v", err)
	}
	if want := 20 + 6 - 1; len(seats) != want {
		t.Fatalf("%d seats, want %d", len(seats), want)
	}
	prices := map[string]int64{}
	ids := map[uuid.UUID]bool{}
	for _, s := range seats {
		if s.EventID != event.ID || s.Status != domain.SeatAvailable {
			t.Fatalf("seat %+v must belong to the event and start available", s)
		}
		if ids[s.ID] {
			t.Fatalf("seat id %s is used twice", s.ID)
		}
		ids[s.ID] = true
		prices[s.Section+"/"+s.Row+"/"+s.Number] = s.PriceMinor
	}
	if _, present := prices["Floor/1/1"]; present {
		t.Fatalf("removed seat Floor/1/1 is still on the map")
	}
	if prices["Floor/2/2"] != 12000 || prices["Floor/1/2"] != 8000 || prices["Balcony/2/3"] != 5000 {
		t.Fatalf("prices = %v: override must apply to one seat only and sections keep their own price", prices)
	}
}

func TestLayoutsThatCannotBeBuiltAreRejectedWithTheReasonTheClientNeeds(t *testing.T) {
	start, end := window()
	a := domain.SectionSpec{Name: "A", Rows: 4, SeatsPerRow: 4, PriceMinor: 100}
	tests := []struct {
		name    string
		layout  domain.LayoutSpec
		wantErr error
	}{
		{"no sections", domain.LayoutSpec{}, domain.ErrEventRequiresSeats},
		{"every seat removed", domain.LayoutSpec{
			Sections:   []domain.SectionSpec{{Name: "A", Rows: 1, SeatsPerRow: 1, PriceMinor: 1}},
			Exceptions: []domain.SeatException{{Section: "A", Row: "1", Number: "1", Remove: true}},
		}, domain.ErrEventRequiresSeats},
		{"zero rows", domain.LayoutSpec{Sections: []domain.SectionSpec{{Name: "A", Rows: 0, SeatsPerRow: 1}}}, domain.ErrInvalidLayout},
		{"negative price", domain.LayoutSpec{Sections: []domain.SectionSpec{{Name: "A", Rows: 1, SeatsPerRow: 1, PriceMinor: -1}}}, domain.ErrInvalidLayout},
		{"duplicate section once trimmed", domain.LayoutSpec{Sections: []domain.SectionSpec{
			{Name: "A", Rows: 1, SeatsPerRow: 1}, {Name: " A ", Rows: 1, SeatsPerRow: 1},
		}}, domain.ErrInvalidLayout},
		{"exception for a section that does not exist", domain.LayoutSpec{
			Sections: []domain.SectionSpec{a}, Exceptions: []domain.SeatException{{Section: "B", Row: "1", Number: "1", Remove: true}},
		}, domain.ErrInvalidLayout},
		{"exception outside the grid", domain.LayoutSpec{
			Sections: []domain.SectionSpec{a}, Exceptions: []domain.SeatException{{Section: "A", Row: "9", Number: "1", Remove: true}},
		}, domain.ErrInvalidLayout},
		{"exception that neither removes nor reprices", domain.LayoutSpec{
			Sections: []domain.SectionSpec{a}, Exceptions: []domain.SeatException{{Section: "A", Row: "1", Number: "1"}},
		}, domain.ErrInvalidLayout},
		{"exception with a negative price", domain.LayoutSpec{
			Sections: []domain.SectionSpec{a}, Exceptions: []domain.SeatException{{Section: "A", Row: "1", Number: "1", PriceMinor: price(-1)}},
		}, domain.ErrInvalidLayout},
		{"two exceptions for one seat", domain.LayoutSpec{
			Sections: []domain.SectionSpec{a}, Exceptions: []domain.SeatException{
				{Section: "A", Row: "1", Number: "1", Remove: true}, {Section: "A", Row: "1", Number: "1", PriceMinor: price(5)},
			},
		}, domain.ErrInvalidLayout},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			event, seats, err := domain.NewEventWithSeats("Gala", "", "Hall", start, end, "", tc.layout)

			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if event != nil || seats != nil {
				t.Fatalf("a rejected layout must produce nothing, got %+v / %d seats", event, len(seats))
			}
		})
	}
}

func TestTheSeatCapIsEnforcedEvenWhenRowsTimesSeatsOverflowAnInteger(t *testing.T) {
	start, end := window()
	tests := []struct {
		name     string
		sections []domain.SectionSpec
	}{
		{"one section over the cap", []domain.SectionSpec{{Name: "A", Rows: domain.MaxSeatsPerEvent + 1, SeatsPerRow: 1}}},
		{"two sections that only exceed it together", []domain.SectionSpec{
			{Name: "A", Rows: domain.MaxSeatsPerEvent, SeatsPerRow: 1}, {Name: "B", Rows: 1, SeatsPerRow: 1},
		}},
		{"product that wraps around to zero", []domain.SectionSpec{{Name: "A", Rows: 1 << 32, SeatsPerRow: 1 << 32}}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, _, err := domain.NewEventWithSeats("Gala", "", "Hall", start, end, "", domain.LayoutSpec{Sections: tc.sections})

			if !errors.Is(err, domain.ErrLayoutTooLarge) {
				t.Fatalf("err = %v, want ErrLayoutTooLarge", err)
			}
		})
	}
}

func TestASeatCanOnlyBeReservedFromAvailableAndReleasedFromReserved(t *testing.T) {
	steps := []struct {
		name       string
		act        func(*domain.Seat) error
		wantErr    error
		wantStatus string
	}{
		{"release before anything was reserved", (*domain.Seat).Release, domain.ErrSeatUnavailable, domain.SeatAvailable},
		{"reserve", (*domain.Seat).Reserve, nil, domain.SeatReserved},
		{"reserve twice", (*domain.Seat).Reserve, domain.ErrSeatUnavailable, domain.SeatReserved},
		{"release", (*domain.Seat).Release, nil, domain.SeatAvailable},
	}
	seat, err := domain.NewSeat(uuid.New(), "A", "1", "1", 100)
	if err != nil {
		t.Fatal(err)
	}

	for _, step := range steps {
		if err := step.act(seat); !errors.Is(err, step.wantErr) || seat.Status != step.wantStatus {
			t.Fatalf("%s: got (%v, %s), want (%v, %s)", step.name, err, seat.Status, step.wantErr, step.wantStatus)
		}
	}

	seat.Status = domain.SeatBooked
	if err := seat.Release(); !errors.Is(err, domain.ErrSeatUnavailable) || seat.Status != domain.SeatBooked {
		t.Fatalf("a booked seat must never go back on sale: got (%v, %s)", err, seat.Status)
	}
}

func TestAReservationMovesForwardOnceAndRepeatsAreHarmless(t *testing.T) {
	compensate := func(r *domain.SeatReservation) error { return r.Release("reservation_timeout") }
	ownerCancel := func(r *domain.SeatReservation) error { return r.Release(domain.ReasonUserCancelled) }
	tests := []struct {
		name       string
		start      string
		act        func(*domain.SeatReservation) error
		wantStatus string
		wantErr    error
	}{
		{"finalize a held reservation", domain.ReservationHeld, (*domain.SeatReservation).Finalize, domain.ReservationFinalized, nil},
		{"finalize twice", domain.ReservationFinalized, (*domain.SeatReservation).Finalize, domain.ReservationFinalized, nil},
		{"a confirmation overtaken by the owner's cancellation", domain.ReservationReleased, (*domain.SeatReservation).Finalize, domain.ReservationReleased, nil},
		{"release a held reservation", domain.ReservationHeld, compensate, domain.ReservationReleased, nil},
		{"release twice", domain.ReservationReleased, compensate, domain.ReservationReleased, nil},
		{"a compensation cannot release a paid reservation", domain.ReservationFinalized, compensate, domain.ReservationFinalized, domain.ErrReservationNotHeld},
		{"the owner releases a paid reservation", domain.ReservationFinalized, ownerCancel, domain.ReservationReleased, nil},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := &domain.SeatReservation{Status: tc.start}

			err := tc.act(r)

			if !errors.Is(err, tc.wantErr) || r.Status != tc.wantStatus {
				t.Fatalf("got (%v, %s), want (%v, %s)", err, r.Status, tc.wantErr, tc.wantStatus)
			}
		})
	}
}

func TestAConfirmedReservationIsReleasedOnlyWhenAPersonOrTheEventEndsTheBooking(t *testing.T) {
	tests := []struct {
		reason     string
		wantStatus string
		wantErr    error
	}{
		{domain.ReasonUserCancelled, domain.ReservationReleased, nil},
		{domain.ReasonEventCancelled, domain.ReservationReleased, nil},
		{domain.ReasonAdminCancelled, domain.ReservationReleased, nil},
		{"reservation_timeout", domain.ReservationFinalized, domain.ErrReservationNotHeld},
		{"hold_expired", domain.ReservationFinalized, domain.ErrReservationNotHeld},
		{domain.ReasonSeatUnavailable, domain.ReservationFinalized, domain.ErrReservationNotHeld},
		{domain.ReasonSalesPaused, domain.ReservationFinalized, domain.ErrReservationNotHeld},
	}
	for _, tc := range tests {
		t.Run(tc.reason, func(t *testing.T) {
			r := &domain.SeatReservation{Status: domain.ReservationFinalized}

			err := r.Release(tc.reason)

			if !errors.Is(err, tc.wantErr) || r.Status != tc.wantStatus {
				t.Fatalf("got (%v, %s), want (%v, %s)", err, r.Status, tc.wantErr, tc.wantStatus)
			}
		})
	}
}

func TestOnlyAnOnSaleEventThatHasNotEndedTakesReservationsAndTheRefusalNamesTheStrongestReason(t *testing.T) {
	now := time.Date(2030, 6, 1, 12, 0, 0, 0, time.UTC)
	future, past := now.Add(time.Hour), now.Add(-time.Hour)
	tests := []struct {
		name       string
		status     domain.EventStatus
		endsAt     time.Time
		wantReason string
		wantRefuse bool
	}{
		{"on sale", domain.EventOnSale, future, "", false},
		{"on sale and ending exactly now", domain.EventOnSale, now, domain.ReasonEventEnded, true},
		{"draft", domain.EventDraft, future, domain.ReasonEventNotFound, true},
		{"draft that has ended", domain.EventDraft, past, domain.ReasonEventNotFound, true},
		{"paused", domain.EventPaused, future, domain.ReasonSalesPaused, true},
		{"paused that has ended", domain.EventPaused, past, domain.ReasonEventEnded, true},
		{"cancelled", domain.EventCancelled, future, domain.ReasonEventCancelled, true},
		{"cancelled that has ended", domain.EventCancelled, past, domain.ReasonEventCancelled, true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			e := domain.Event{Status: tc.status, EndsAt: tc.endsAt}

			reason, refused := e.ReservationRefusal(now)

			if reason != tc.wantReason || refused != tc.wantRefuse {
				t.Fatalf("got (%q, %v), want (%q, %v)", reason, refused, tc.wantReason, tc.wantRefuse)
			}
		})
	}
}

func TestAnEventMovesOnlyAlongPublishPauseAndResumeBeforeItEnds(t *testing.T) {
	start, end := window()
	actions := []struct {
		name  string
		apply func(*domain.Event, time.Time) error
		from  domain.EventStatus
		to    domain.EventStatus
	}{
		{"publish", (*domain.Event).Publish, domain.EventDraft, domain.EventOnSale},
		{"pause", (*domain.Event).Pause, domain.EventOnSale, domain.EventPaused},
		{"resume", (*domain.Event).Resume, domain.EventPaused, domain.EventOnSale},
	}
	statuses := []domain.EventStatus{domain.EventDraft, domain.EventOnSale, domain.EventPaused, domain.EventCancelled}

	for _, action := range actions {
		for _, from := range statuses {
			for _, ended := range []bool{false, true} {
				now := start
				if ended {
					now = end
				}
				event := domain.Event{ID: uuid.New(), Name: "Gala", Venue: "Grand Hall", StartsAt: start, EndsAt: end, Status: from}

				err := action.apply(&event, now)

				if from == action.from && !ended {
					if err != nil || event.Status != action.to || event.StatusChangedAt == nil || !event.StatusChangedAt.Equal(now) {
						t.Fatalf("%s from %s = %v, %+v, want %s", action.name, from, err, event, action.to)
					}
					continue
				}
				if !errors.Is(err, domain.ErrInvalidTransition) || event.Status != from || event.StatusChangedAt != nil {
					t.Fatalf("%s from %s ended=%v = %v, %+v, want ErrInvalidTransition and no change", action.name, from, ended, err, event)
				}
			}
		}
	}
}

func TestAnEditReportsWhatChangedAndIsAReschedulingOnlyWhenTheDatesOfAnEventOnSaleOrPausedMove(t *testing.T) {
	start, end := window()
	later := end.Add(time.Hour)
	elsewhere := time.FixedZone("UTC+7", 7*60*60)
	tests := []struct {
		name           string
		status         domain.EventStatus
		now            time.Time
		evName         string
		startsAt       time.Time
		endsAt         time.Time
		want           []string
		wantReschedule bool
		wantErr        error
	}{
		{"unchanged values change nothing", domain.EventOnSale, start, "Gala", start, end, []string{}, false, nil},
		{"the same instants written in another zone change nothing", domain.EventPaused, start, "Gala", start.In(elsewhere), end.In(elsewhere), []string{}, false, nil},
		{"a difference too small to be stored changes nothing", domain.EventOnSale, start, "Gala", start.Add(999 * time.Nanosecond), end, []string{}, false, nil},
		{"a new name alone is not a rescheduling", domain.EventOnSale, start, "Gala Night", start, end, []string{"name"}, false, nil},
		{"moving only the start of an event on sale", domain.EventOnSale, start, "Gala", start.Add(time.Hour), end, []string{"starts_at"}, true, nil},
		{"moving only the end of a paused event", domain.EventPaused, start, "Gala", start, later, []string{"ends_at"}, true, nil},
		{"moving the dates of a draft tells nobody", domain.EventDraft, start, "Gala", start.Add(time.Hour), later, []string{"starts_at", "ends_at"}, false, nil},
		{"ends_at at or before now is refused", domain.EventOnSale, end, "Gala", start, end, nil, false, domain.ErrInvalidEvent},
		{"a blank name is refused", domain.EventOnSale, start, "  ", start, end, nil, false, domain.ErrInvalidEvent},
		{"a cancelled event is not editable", domain.EventCancelled, start, "Gala", start, later, nil, false, domain.ErrEventNotEditable},
		{"an ended event is not editable even with a later ends_at", domain.EventOnSale, end, "Gala", start, later, nil, false, domain.ErrEventNotEditable},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			event := domain.Event{ID: uuid.New(), Name: "Gala", Venue: "Grand Hall", StartsAt: start, EndsAt: end, Status: tc.status}

			changed, rescheduled, err := event.UpdateDetails(tc.evName, "", "Grand Hall", tc.startsAt, tc.endsAt, tc.now)

			if !errors.Is(err, tc.wantErr) {
				t.Fatalf("err = %v, want %v", err, tc.wantErr)
			}
			if rescheduled != tc.wantReschedule {
				t.Fatalf("rescheduled = %v, want %v", rescheduled, tc.wantReschedule)
			}
			if tc.wantErr == nil && !slices.Equal(changed, tc.want) {
				t.Fatalf("changed = %v, want %v", changed, tc.want)
			}
			if tc.wantErr != nil && (event.Name != "Gala" || !event.EndsAt.Equal(end)) {
				t.Fatalf("event changed to %+v on a refusal", event)
			}
		})
	}
}

func TestOnlyAnOnSaleOrPausedEventThatHasNotEndedIsCancelledAndOnlyWithAReason(t *testing.T) {
	start, end := window()
	longest := strings.Repeat("é", domain.MaxCancelReasonLength)
	tests := []struct {
		name    string
		status  domain.EventStatus
		now     time.Time
		reason  string
		want    string
		wantErr error
	}{
		{"on sale, reason trimmed", domain.EventOnSale, start, "  Venue flooded\n", "Venue flooded", nil},
		{"paused, 500 two-byte characters", domain.EventPaused, start, longest, longest, nil},
		{"draft", domain.EventDraft, start, "Flood", "", domain.ErrInvalidTransition},
		{"already cancelled", domain.EventCancelled, start, "Flood", "", domain.ErrInvalidTransition},
		{"ending exactly now", domain.EventOnSale, end, "Flood", "", domain.ErrInvalidTransition},
		{"blank reason", domain.EventOnSale, start, " \n ", "", domain.ErrInvalidCancelReason},
		{"501 characters", domain.EventOnSale, start, longest + "a", "", domain.ErrInvalidCancelReason},
		{"a NUL byte", domain.EventOnSale, start, "Flood\x00", "", domain.ErrInvalidCancelReason},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			event := domain.Event{Status: tc.status, EndsAt: end}

			err := event.Cancel(tc.reason, tc.now)

			if tc.wantErr != nil {
				if !errors.Is(err, tc.wantErr) || event.Status != tc.status || event.CancelReason != nil || event.StatusChangedAt != nil {
					t.Fatalf("Cancel = %v, %+v, want %v and no change", err, event, tc.wantErr)
				}
				return
			}
			if err != nil || event.Status != domain.EventCancelled || event.CancelReason == nil || *event.CancelReason != tc.want ||
				event.StatusChangedAt == nil || !event.StatusChangedAt.Equal(tc.now) {
				t.Fatalf("Cancel = %v, %+v, want cancelled with reason %q", err, event, tc.want)
			}
		})
	}
}
