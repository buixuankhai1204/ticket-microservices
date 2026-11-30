package domain

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

type SeatFilter struct {
	Section *string
}

func NewSeatFilter(section *string) (SeatFilter, error) {
	if section != nil && (!utf8.ValidString(*section) || strings.ContainsRune(*section, 0)) {
		return SeatFilter{}, fmt.Errorf("%w: section is not valid text", ErrInvalidSeatFilter)
	}
	return SeatFilter{Section: section}, nil
}

type SectionSummary struct {
	Name           string
	TotalSeats     int
	AvailableSeats int
	MinPriceMinor  int64
}
