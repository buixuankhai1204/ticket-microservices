package domain_test

import (
	"math"
	"reflect"
	"testing"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

func TestAnEventSummaryAddsEachSectionAndTheTotalsCountingOnlyBookedSeatsTowardsTheValue(t *testing.T) {
	summary := domain.NewEventSummary([]domain.SeatGroup{
		{Section: "A", Status: domain.SeatAvailable, Seats: 4, ValueMinor: 400},
		{Section: "A", Status: domain.SeatBooked, Seats: 2, ValueMinor: 250},
		{Section: "B", Status: domain.SeatReserved, Seats: 1, ValueMinor: 90},
		{Section: "B", Status: domain.SeatBooked, Seats: 3, ValueMinor: 600},
	})

	want := domain.EventSummary{
		Sections: []domain.SectionSeats{
			{Name: "A", SeatCounts: domain.SeatCounts{Capacity: 6, Available: 4, Booked: 2}, BookedValueMinor: 250},
			{Name: "B", SeatCounts: domain.SeatCounts{Capacity: 4, Reserved: 1, Booked: 3}, BookedValueMinor: 600},
		},
		Totals: domain.SectionSeats{SeatCounts: domain.SeatCounts{Capacity: 10, Available: 4, Reserved: 1, Booked: 5}, BookedValueMinor: 850},
	}
	if !reflect.DeepEqual(summary, want) {
		t.Fatalf("summary = %+v, want %+v", summary, want)
	}
}

func TestABookedValueTooLargeToHoldStaysAtTheMaximumInEachSectionAndInTheTotals(t *testing.T) {
	summary := domain.NewEventSummary([]domain.SeatGroup{
		{Section: "A", Status: domain.SeatBooked, Seats: 1, ValueMinor: math.MaxInt64 - 1},
		{Section: "B", Status: domain.SeatBooked, Seats: 1, ValueMinor: 5},
	})

	if summary.Sections[0].BookedValueMinor != math.MaxInt64-1 || summary.Sections[1].BookedValueMinor != 5 ||
		summary.Totals.BookedValueMinor != math.MaxInt64 {
		t.Fatalf("booked values = %d, %d, total %d, want the total capped at %d",
			summary.Sections[0].BookedValueMinor, summary.Sections[1].BookedValueMinor, summary.Totals.BookedValueMinor, int64(math.MaxInt64))
	}
}
