package domain

import (
	"math"

	"github.com/google/uuid"
)

type SeatCounts struct {
	Capacity  int
	Available int
	Reserved  int
	Booked    int
}

func (c *SeatCounts) Add(status string, seats int) {
	c.Capacity += seats
	switch status {
	case SeatAvailable:
		c.Available += seats
	case SeatReserved:
		c.Reserved += seats
	case SeatBooked:
		c.Booked += seats
	}
}

type AdminEvent struct {
	Event
	Seats SeatCounts
}

type SeatGroup struct {
	EventID    uuid.UUID
	Section    string
	Status     string
	Seats      int
	ValueMinor int64
}

type SectionSeats struct {
	Name string
	SeatCounts
	BookedValueMinor int64
}

func (s *SectionSeats) add(g SeatGroup) {
	s.Add(g.Status, g.Seats)
	if g.Status == SeatBooked {
		s.BookedValueMinor = saturatingAdd(s.BookedValueMinor, g.ValueMinor)
	}
}

type EventSummary struct {
	Sections []SectionSeats
	Totals   SectionSeats
}

func NewEventSummary(groups []SeatGroup) EventSummary {
	summary := EventSummary{Sections: []SectionSeats{}}
	index := map[string]int{}
	for _, g := range groups {
		i, seen := index[g.Section]
		if !seen {
			i = len(summary.Sections)
			index[g.Section] = i
			summary.Sections = append(summary.Sections, SectionSeats{Name: g.Section})
		}
		summary.Sections[i].add(g)
		summary.Totals.add(g)
	}
	return summary
}

func saturatingAdd(a, b int64) int64 {
	if b > math.MaxInt64-a {
		return math.MaxInt64
	}
	return a + b
}
