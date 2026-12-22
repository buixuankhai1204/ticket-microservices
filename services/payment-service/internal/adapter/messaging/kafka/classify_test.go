package kafka

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func TestOnlyFailuresThatCouldSucceedLaterAreRetried(t *testing.T) {
	tests := []struct {
		name string
		err  error
		want bool
	}{
		{"serialization failure", &domain.RepositoryError{Err: &pgconn.PgError{Code: "40001"}}, true},
		{"deadlock", &domain.RepositoryError{Err: &pgconn.PgError{Code: "40P01"}}, true},
		{"lock not available", &domain.RepositoryError{Err: &pgconn.PgError{Code: "55P03"}}, true},
		{"connection failure", &domain.RepositoryError{Err: &pgconn.PgError{Code: "08006"}}, true},
		{"server shutting down", &domain.RepositoryError{Err: &pgconn.PgError{Code: "57P01"}}, true},
		{"wrapped twice", fmt.Errorf("handler: %w", &domain.RepositoryError{Err: &pgconn.PgError{Code: "40001"}}), true},
		{"no database code at all, such as a pool timeout", &domain.RepositoryError{Err: errors.New("pool exhausted")}, true},
		{"unique violation", &domain.RepositoryError{Err: &pgconn.PgError{Code: "23505"}}, false},
		{"check violation", &domain.RepositoryError{Err: &pgconn.PgError{Code: "23514"}}, false},
		{"undefined table", &domain.RepositoryError{Err: &pgconn.PgError{Code: "42P01"}}, false},
		{"a rule of the domain", domain.ErrInvalidPayment, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := isRetryable(tc.err); got != tc.want {
				t.Fatalf("isRetryable(%v) = %v, want %v", tc.err, got, tc.want)
			}
		})
	}
}

func TestBookingPaymentRequestedParsesTheFrozenAmount(t *testing.T) {
	ev, err := ParseBookingPaymentRequested([]byte(`{"event_id":"11111111-1111-1111-1111-111111111111","booking_id":"22222222-2222-2222-2222-222222222222","user_id":"33333333-3333-3333-3333-333333333333","ticketed_event_id":"44444444-4444-4444-4444-444444444444","amount_minor":250000,"currency":"VND","hold_expires_at":"2026-12-22T10:10:00Z","occurred_at":"2026-12-22T10:00:00Z"}`))
	if err != nil || ev.AmountMinor != 250000 || ev.Currency != "VND" || ev.HoldExpiresAt.Minute() != 10 {
		t.Fatalf("ev=%+v err=%v", ev, err)
	}
	if _, err := ParseBookingPaymentRequested([]byte(`{"event_id":"nope"}`)); err == nil {
		t.Fatal("a bad id parsed")
	}
}

func TestABadCurrencyOrAnOverlongValueIsRejectedWithoutEchoingItAll(t *testing.T) {
	long := strings.Repeat("x", 500)
	base := `{"event_id":"11111111-1111-1111-1111-111111111111","booking_id":"22222222-2222-2222-2222-222222222222","user_id":"33333333-3333-3333-3333-333333333333","ticketed_event_id":"44444444-4444-4444-4444-444444444444","amount_minor":1,"currency":%q,"hold_expires_at":"2026-12-22T10:10:00Z","occurred_at":"2026-12-22T10:00:00Z"}`
	for _, bad := range []string{"vnd", "123", "ÀB", "VN", "VNDD"} {
		if _, err := ParseBookingPaymentRequested([]byte(fmt.Sprintf(base, bad))); err == nil {
			t.Fatalf("currency %q parsed", bad)
		}
	}
	_, err := ParseBookingPaymentRequested([]byte(fmt.Sprintf(base, long)))
	if err == nil || len(err.Error()) > 120 {
		t.Fatalf("err=%v", err)
	}
}

func TestTruncatingAMultiByteValueNeverSplitsACharacter(t *testing.T) {
	got := truncate(strings.Repeat("é", 100))
	if !utf8.ValidString(got) || utf8.RuneCountInString(got) != 64 {
		t.Fatalf("got %d runes, valid=%v", utf8.RuneCountInString(got), utf8.ValidString(got))
	}
}
