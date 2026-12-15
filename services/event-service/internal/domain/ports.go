package domain

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const MaxEventSearchLength = 100

type EventFilter struct {
	UpcomingOnly bool
	PastOnly     bool
	Statuses     []EventStatus
	NameContains string
}

var allEventStatuses = []EventStatus{EventDraft, EventOnSale, EventPaused, EventCancelled}

func NewAdminEventFilter(statuses []string, nameContains, when string) (EventFilter, error) {
	f := EventFilter{NameContains: nameContains}
	for _, s := range statuses {
		status := EventStatus(s)
		if !slices.Contains(allEventStatuses, status) {
			return EventFilter{}, fmt.Errorf("%w: status must be one of draft, on_sale, paused, cancelled", ErrInvalidEventFilter)
		}
		if !slices.Contains(f.Statuses, status) {
			f.Statuses = append(f.Statuses, status)
		}
	}
	if !utf8.ValidString(nameContains) || strings.ContainsRune(nameContains, 0) ||
		utf8.RuneCountInString(nameContains) > MaxEventSearchLength {
		return EventFilter{}, fmt.Errorf("%w: q must be text of at most %d characters", ErrInvalidEventFilter, MaxEventSearchLength)
	}
	switch when {
	case "":
	case "upcoming":
		f.UpcomingOnly = true
	case "past":
		f.PastOnly = true
	default:
		return EventFilter{}, fmt.Errorf("%w: when must be upcoming or past", ErrInvalidEventFilter)
	}
	return f, nil
}
