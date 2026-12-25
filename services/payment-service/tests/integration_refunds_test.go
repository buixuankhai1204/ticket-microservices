//go:build integration

package tests

import (
	"context"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type scriptedRefunds struct {
	mu       sync.Mutex
	results  []error
	calls    []domain.RefundRequest
	inflight atomic.Int32
	delay    time.Duration
}

func (s *scriptedRefunds) CreateSession(context.Context, domain.SessionRequest) (domain.Session, error) {
	return domain.Session{}, nil
}
func (s *scriptedRefunds) ExpireSession(context.Context, string) error { return nil }
func (s *scriptedRefunds) ParseWebhook(domain.WebhookRequest, domain.AmountLookup) (domain.WebhookEvent, error) {
	return domain.WebhookEvent{}, nil
}
func (s *scriptedRefunds) QueryStatus(context.Context, domain.StatusQuery) (domain.ProviderStatus, error) {
	return domain.ProviderStatus{Outcome: domain.OutcomePending}, nil
}

func (s *scriptedRefunds) Refund(_ context.Context, req domain.RefundRequest) (string, error) {
	s.inflight.Add(1)
	defer s.inflight.Add(-1)
	time.Sleep(s.delay)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.calls = append(s.calls, req)
	var err error
	if len(s.results) > 0 {
		err, s.results = s.results[0], s.results[1:]
	}
	if err != nil {
		return "", err
	}
	return "re_" + req.PaymentID.String(), nil
}

func (s *scriptedRefunds) callCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return len(s.calls)
}

type registry struct{ p domain.PaymentProvider }

func (r registry) For(domain.Method) (domain.PaymentProvider, error) { return r.p, nil }

func refundRunner(f *fixture, p domain.PaymentProvider, max int) *usecase.RunRefundsUseCase {
	return usecase.NewRunRefundsUseCase(f.pool, postgres.New(), postgres.NewAdvisoryLocker(f.pool), registry{p}, usecase.RefundSettings{BatchSize: 10, MaxAttempts: max, StaleAfter: 5 * time.Minute}, logger.New())
}

func (f *fixture) paidAndCancelled(t *testing.T) uuid.UUID {
	t.Helper()
	booking := uuid.New()
	if _, err := f.payable.Execute(context.Background(), requestedFor(booking)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(context.Background(),
		`UPDATE payments SET status = 'succeeded', method = 'card', provider_ref = 'cs_1', paid_at = now() WHERE booking_id = $1`, booking); err != nil {
		t.Fatal(err)
	}
	if _, err := f.cancel.Execute(context.Background(), cancelledFor(booking)); err != nil {
		t.Fatal(err)
	}
	return booking
}

type refundRow struct {
	status, ref, reason string
	attempts            int
	dueInFuture         bool
}

func (f *fixture) refundRow(t *testing.T, booking uuid.UUID) refundRow {
	t.Helper()
	var r refundRow
	err := f.pool.QueryRow(context.Background(),
		`SELECT refund_status, COALESCE(refund_ref, ''), COALESCE(refund_failure_reason, ''), refund_attempts,
		        COALESCE(next_refund_at > now(), false)
		 FROM payments WHERE booking_id = $1`, booking).Scan(&r.status, &r.ref, &r.reason, &r.attempts, &r.dueInFuture)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func (f *fixture) makeDue(t *testing.T, booking uuid.UUID) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET next_refund_at = now() - interval '1 second' WHERE booking_id = $1`, booking); err != nil {
		t.Fatal(err)
	}
}

func TestAPaidCancelledBookingIsRefundedOnceWithItsPaymentIdAndAmount(t *testing.T) {
	f := newFixture(t)
	booking := f.paidAndCancelled(t)
	prov := &scriptedRefunds{}
	uc := refundRunner(f, prov, 3)

	for i := 0; i < 2; i++ {
		if _, err := uc.Execute(context.Background()); err != nil {
			t.Fatal(err)
		}
	}

	got := f.refundRow(t, booking)
	if got.status != "refunded" || got.ref == "" || prov.callCount() != 1 {
		t.Fatalf("row %+v after %d provider calls", got, prov.callCount())
	}
	if c := prov.calls[0]; c.Amount != 750000 || c.ProviderRef != "cs_1" || c.PaymentID == uuid.Nil {
		t.Fatalf("refund request %+v", c)
	}
}

func TestATransientFailureBacksOffThenTheNextRunRefunds(t *testing.T) {
	f := newFixture(t)
	booking := f.paidAndCancelled(t)
	prov := &scriptedRefunds{results: []error{&domain.ProviderError{Transient: true, Reason: "503"}, nil}}
	uc := refundRunner(f, prov, 3)

	if _, err := uc.Execute(context.Background()); err != nil {
		t.Fatal(err)
	}
	got := f.refundRow(t, booking)
	if got.status != "pending" || got.attempts != 1 || !got.dueInFuture || got.reason == "" {
		t.Fatalf("after 503: %+v", got)
	}

	if _, err := uc.Execute(context.Background()); err != nil || prov.callCount() != 1 {
		t.Fatalf("a row not yet due was retried: calls %d err %v", prov.callCount(), err)
	}

	f.makeDue(t, booking)
	if _, err := uc.Execute(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := f.refundRow(t, booking); got.status != "refunded" || got.ref == "" {
		t.Fatalf("after retry: %+v", got)
	}
}

func TestAPermanentRejectionAndExhaustedAttemptsBothEndFailed(t *testing.T) {
	tests := []struct {
		name         string
		max          int
		runs         int
		err          error
		wantAttempts int
	}{
		{"permanent rejection", 3, 1, &domain.ProviderError{Reason: "rejected"}, 1},
		{"attempts exhausted", 2, 2, &domain.ProviderError{Transient: true, Reason: "503"}, 2},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := newFixture(t)
			booking := f.paidAndCancelled(t)
			prov := &scriptedRefunds{results: []error{tc.err, tc.err}}
			uc := refundRunner(f, prov, tc.max)
			for i := 0; i < tc.runs; i++ {
				f.makeDue(t, booking)
				if _, err := uc.Execute(context.Background()); err != nil {
					t.Fatal(err)
				}
			}
			got := f.refundRow(t, booking)
			if got.status != "failed" || got.attempts != tc.wantAttempts || got.reason == "" || got.dueInFuture {
				t.Fatalf("row %+v", got)
			}
			f.makeDue(t, booking)
			if _, err := uc.Execute(context.Background()); err != nil || prov.callCount() != tc.runs {
				t.Fatalf("a failed refund was retried: calls %d err %v", prov.callCount(), err)
			}
			n, err := countFailed(f)
			if err != nil || n != 1 {
				t.Fatalf("failed gauge source %d err %v", n, err)
			}
		})
	}
}

func countFailed(f *fixture) (int, error) {
	tx, err := f.pool.Begin(context.Background())
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(context.Background())
	return postgres.New().CountFailedRefunds(context.Background(), tx)
}

func TestARefundingRowOlderThanFiveMinutesIsReturnedToPendingAndRefunded(t *testing.T) {
	f := newFixture(t)
	fresh := f.paidAndCancelled(t)
	stale := f.paidAndCancelled(t)
	if _, err := f.pool.Exec(context.Background(),
		`UPDATE payments SET refund_status = 'refunding', updated_at = now() - interval '6 minutes' WHERE booking_id = $1`, stale); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(context.Background(),
		`UPDATE payments SET refund_status = 'refunding', updated_at = now() - interval '1 minute' WHERE booking_id = $1`, fresh); err != nil {
		t.Fatal(err)
	}
	hung := f.paidAndCancelled(t)
	if _, err := f.pool.Exec(context.Background(),
		`UPDATE payments SET refund_status = 'refunding', refund_attempts = 2, updated_at = now() - interval '6 minutes' WHERE booking_id = $1`, hung); err != nil {
		t.Fatal(err)
	}
	prov := &scriptedRefunds{}

	tally, err := refundRunner(f, prov, 3).Execute(context.Background())
	if err != nil || tally.Requeued != 2 || tally.Refunded != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
	if got := f.refundRow(t, stale); got.status != "refunded" || got.attempts != 1 {
		t.Fatalf("stale %+v", got)
	}
	if got := f.refundRow(t, fresh); got.status != "refunding" {
		t.Fatalf("fresh %+v", got)
	}
	if got := f.refundRow(t, hung); got.status != "failed" || got.attempts != 3 || got.reason == "" {
		t.Fatalf("a call that never finished must reach the attempt limit: %+v", got)
	}
}

func TestTwoJobInstancesRefundEachPaymentExactlyOnce(t *testing.T) {
	f := newFixture(t)
	var bookings []uuid.UUID
	for i := 0; i < 4; i++ {
		bookings = append(bookings, f.paidAndCancelled(t))
	}
	prov := &scriptedRefunds{delay: 150 * time.Millisecond}

	var wg sync.WaitGroup
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := refundRunner(f, prov, 3).Execute(context.Background()); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()

	if prov.callCount() != 4 {
		t.Fatalf("provider called %d times for 4 payments", prov.callCount())
	}
	for _, b := range bookings {
		if got := f.refundRow(t, b); got.status != "refunded" {
			t.Fatalf("row %+v", got)
		}
	}
}
