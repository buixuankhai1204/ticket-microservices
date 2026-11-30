package domain

import (
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

const MaxSeatIDsPerFilter = 100

type SeatFilter struct {
	Section *string
	IDs     []uuid.UUID
}

func NewSeatFilter(section *string, ids []uuid.UUID) (SeatFilter, error) {
	if section != nil && (!utf8.ValidString(*section) || strings.ContainsRune(*section, 0)) {
		return SeatFilter{}, fmt.Errorf("%w: section is not valid text", ErrInvalidSeatFilter)
	}
	if ids == nil {
		return SeatFilter{Section: section}, nil
	}

	distinct := slices.Clone(ids)
	slices.SortFunc(distinct, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
	distinct = slices.Compact(distinct)
	if len(distinct) == 0 || len(distinct) > MaxSeatIDsPerFilter {
		return SeatFilter{}, fmt.Errorf("%w: ids must list 1 to %d seats", ErrInvalidSeatFilter, MaxSeatIDsPerFilter)
	}
	return SeatFilter{Section: section, IDs: distinct}, nil
}

type SectionSummary struct {
	Name           string
	TotalSeats     int
	AvailableSeats int
	MinPriceMinor  int64
}
