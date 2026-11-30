package domain_test

import (
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

func TestASeatFilterTakesAtMostAHundredDifferentSeats(t *testing.T) {
	hundred := make([]uuid.UUID, domain.MaxSeatIDsPerFilter)
	for i := range hundred {
		hundred[i] = uuid.New()
	}

	filter, err := domain.NewSeatFilter(nil, append(hundred, hundred[0], hundred[99]))
	if err != nil || len(filter.IDs) != domain.MaxSeatIDsPerFilter {
		t.Fatalf("a hundred seats with repeats = (%d ids, %v), want them accepted once each", len(filter.IDs), err)
	}

	for name, ids := range map[string][]uuid.UUID{
		"one too many":  append(hundred, uuid.New()),
		"an empty list": {},
	} {
		if _, err := domain.NewSeatFilter(nil, ids); !errors.Is(err, domain.ErrInvalidSeatFilter) {
			t.Errorf("%s: err = %v, want ErrInvalidSeatFilter", name, err)
		}
	}

	unfiltered, err := domain.NewSeatFilter(nil, nil)
	if err != nil || unfiltered.IDs != nil || unfiltered.Section != nil {
		t.Fatalf("no filter = (%+v, %v)", unfiltered, err)
	}
	for _, section := range []string{"a\x00b", "\xff"} {
		if _, err := domain.NewSeatFilter(&section, nil); !errors.Is(err, domain.ErrInvalidSeatFilter) {
			t.Errorf("section %q: err = %v, want ErrInvalidSeatFilter", section, err)
		}
	}
}
