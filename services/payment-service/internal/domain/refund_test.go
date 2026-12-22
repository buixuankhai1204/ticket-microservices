package domain_test

import (
	"errors"
	"testing"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

func TestRefundBackoffDoublesFromThirtySecondsAndStopsAtThirtyMinutes(t *testing.T) {
	want := map[int]time.Duration{1: 30 * time.Second, 2: time.Minute, 3: 2 * time.Minute, 7: 30 * time.Minute, 40: 30 * time.Minute}
	for attempts, d := range want {
		if got := domain.RefundBackoff(attempts); got != d {
			t.Fatalf("backoff(%d) = %s, want %s", attempts, got, d)
		}
	}
}

func TestDecideRefundFailure(t *testing.T) {
	now := time.Date(2026, 12, 22, 10, 0, 0, 0, time.UTC)
	transient := &domain.ProviderError{Transient: true, Reason: "503"}
	permanent := &domain.ProviderError{Reason: "rejected"}
	tests := []struct {
		name         string
		previous     int
		err          error
		wantStatus   domain.RefundStatus
		wantAttempts int
		wantNext     time.Time
	}{
		{"first transient failure retries after the first backoff", 0, transient, domain.RefundPending, 1, now.Add(30 * time.Second)},
		{"third transient failure backs off further", 2, transient, domain.RefundPending, 3, now.Add(2 * time.Minute)},
		{"last allowed attempt exhausts the refund", 4, transient, domain.RefundFailed, 5, time.Time{}},
		{"permanent rejection fails at once", 0, permanent, domain.RefundFailed, 1, time.Time{}},
		{"a provider not configured yet is retried", 0, domain.ErrNotConfigured, domain.RefundPending, 1, now.Add(30 * time.Second)},
		{"an unsupported refund fails at once", 0, domain.ErrNotSupported, domain.RefundFailed, 1, time.Time{}},
		{"an unclassified error is retried", 0, errors.New("boom"), domain.RefundPending, 1, now.Add(30 * time.Second)},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			d := domain.DecideRefundFailure(tc.previous, tc.err, 5, now)
			if d.Status != tc.wantStatus || d.Attempts != tc.wantAttempts || !d.NextAt.Equal(tc.wantNext) || d.Reason == "" {
				t.Fatalf("decision %+v", d)
			}
		})
	}
}
