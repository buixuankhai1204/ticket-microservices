//go:build integration

package tests

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/httpx"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider/vnpay"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/tests/common"
)

type scriptedStatus struct {
	scriptedRefunds
	mu        sync.Mutex
	outcome   domain.ProviderOutcome
	err       error
	onQuery   func()
	queryings int
	expireErr error
}

func (s *scriptedStatus) ExpireSession(context.Context, string) error { return s.expireErr }

func (s *scriptedStatus) QueryStatus(context.Context, domain.StatusQuery) (domain.ProviderStatus, error) {
	if s.onQuery != nil {
		s.onQuery()
	}
	time.Sleep(50 * time.Millisecond)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.queryings++
	return domain.ProviderStatus{Outcome: s.outcome}, s.err
}

func (s *scriptedStatus) queries() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.queryings
}

func reconcileRunner(f *fixture, p domain.PaymentProvider) *usecase.ReconcilePendingUseCase {
	repo := postgres.New()
	return usecase.NewReconcilePendingUseCase(f.pool, repo, postgres.NewAdvisoryLocker(f.pool), registry{p},
		usecase.NewHandleProviderEventUseCase(f.pool, repo), usecase.ReconcileSettings{BatchSize: 10, Lease: time.Minute}, logger.New())
}

func (f *fixture) overduePending(t *testing.T, ref string) uuid.UUID {
	t.Helper()
	booking := uuid.New()
	if _, err := f.payable.Execute(context.Background(), requestedFor(booking)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(context.Background(),
		`UPDATE payments SET status = 'pending', method = 'card', provider_ref = NULLIF($2, ''), session_expires_at = now() - interval '1 minute' WHERE booking_id = $1`,
		booking, ref); err != nil {
		t.Fatal(err)
	}
	return booking
}

type reconcileRow struct {
	status, refund, reason string
	attempts               int
	nextInFuture           bool
}

func (f *fixture) reconcileRow(t *testing.T, booking uuid.UUID) reconcileRow {
	t.Helper()
	var r reconcileRow
	if err := f.pool.QueryRow(context.Background(),
		`SELECT status, refund_status, COALESCE(failure_reason, ''), reconcile_attempts, COALESCE(next_check_at > now() AND status = 'pending', false)
		 FROM payments WHERE booking_id = $1`, booking).Scan(&r.status, &r.refund, &r.reason, &r.attempts, &r.nextInFuture); err != nil {
		t.Fatal(err)
	}
	return r
}

func (f *fixture) run(t *testing.T, uc *usecase.ReconcilePendingUseCase) {
	t.Helper()
	if _, err := uc.Execute(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestReconcilingSettlesEachOverdueAttemptAsTheProviderSays(t *testing.T) {
	unreachable := &domain.ProviderError{Transient: true, Reason: "unreachable"}
	tests := []struct {
		name       string
		ref        string
		outcome    domain.ProviderOutcome
		err        error
		want       reconcileRow
		wantEvents int
		wantQuery  int
	}{
		{"success publishes once", "cs_1", domain.OutcomePaid, nil, reconcileRow{status: "succeeded", refund: "none"}, 1, 1},
		{"failed expires", "cs_1", domain.OutcomeFailed, nil, reconcileRow{status: "expired", refund: "none", reason: "provider_failed"}, 0, 1},
		{"expired expires", "cs_1", domain.OutcomeExpired, nil, reconcileRow{status: "expired", refund: "none", reason: "provider_expired"}, 0, 1},
		{"unreachable stays pending and backs off", "cs_1", "", unreachable, reconcileRow{status: "pending", refund: "none", attempts: 1, nextInFuture: true}, 0, 1},
		{"no provider session expires unasked", "", domain.OutcomePaid, nil, reconcileRow{status: "expired", refund: "none", reason: "no_provider_session"}, 0, 0},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := newFixture(t)
			tap := common.TapOutbox(t, f.pool)
			booking := f.overduePending(t, tc.ref)
			prov := &scriptedStatus{outcome: tc.outcome, err: tc.err}
			uc := reconcileRunner(f, prov)
			f.run(t, uc)
			f.run(t, uc)
			if got := f.reconcileRow(t, booking); got != tc.want {
				t.Fatalf("row %+v, want %+v", got, tc.want)
			}
			if got := len(tap.Events()); got != tc.wantEvents || prov.queries() != tc.wantQuery {
				t.Fatalf("events=%d queries=%d", got, prov.queries())
			}
		})
	}
}

func TestOnlyDueAttemptsAreQueriedAndTwoInstancesQueryEachOnce(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	due := f.overduePending(t, "cs_due")
	early := f.overduePending(t, "cs_early")
	exhausted := f.overduePending(t, "cs_exhausted")
	if _, err := f.pool.Exec(ctx, `UPDATE payments SET session_expires_at = now() + interval '1 minute' WHERE booking_id = $1`, early); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(ctx, `UPDATE payments SET reconcile_attempts = $2 WHERE booking_id = $1`, exhausted, domain.MaxReconcileAttempts); err != nil {
		t.Fatal(err)
	}
	prov := &scriptedStatus{outcome: domain.OutcomeFailed}
	var wg sync.WaitGroup
	for range 2 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := reconcileRunner(f, prov).Execute(ctx); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	if prov.queries() != 1 || f.reconcileRow(t, due).status != "expired" || f.reconcileRow(t, early).status != "pending" || f.reconcileRow(t, exhausted).status != "pending" {
		t.Fatalf("queries=%d due=%+v early=%+v exhausted=%+v", prov.queries(), f.reconcileRow(t, due), f.reconcileRow(t, early), f.reconcileRow(t, exhausted))
	}
	overdue, err := usecase.NewCountOverduePaymentsUseCase(f.pool, postgres.New()).Execute(ctx)
	if err != nil || overdue.Count != 1 || overdue.OldestCreatedAt == nil {
		t.Fatalf("overdue %+v err %v", overdue, err)
	}
}

func TestABookingCancelledWhileTheProviderIsAskedWinsAndAPaidAnswerIsRefunded(t *testing.T) {
	tests := []struct {
		outcome            domain.ProviderOutcome
		wantStatus, refund string
	}{
		{domain.OutcomePaid, "succeeded", "pending"},
		{domain.OutcomeFailed, "cancelled", "none"},
	}
	for _, tc := range tests {
		t.Run(string(tc.outcome), func(t *testing.T) {
			f := newFixture(t)
			tap := common.TapOutbox(t, f.pool)
			booking := f.overduePending(t, "cs_1")
			prov := &scriptedStatus{outcome: tc.outcome, onQuery: func() {
				if _, err := f.cancel.Execute(context.Background(), cancelledFor(booking)); err != nil {
					t.Error(err)
				}
			}}
			f.run(t, reconcileRunner(f, prov))
			if got := f.reconcileRow(t, booking); got.status != tc.wantStatus || got.refund != tc.refund || got.reason != domain.FailureBookingCancelled || len(tap.Events()) != 0 {
				t.Fatalf("row %+v events %v", got, tap.Types())
			}
		})
	}
}

func TestAnAttemptLockedByAnotherTransactionIsSkippedRatherThanWaitedFor(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	booking := f.overduePending(t, "cs_1")
	tx, err := f.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	if _, err := tx.Exec(ctx, `SELECT 1 FROM payments WHERE booking_id = $1 FOR UPDATE`, booking); err != nil {
		t.Fatal(err)
	}
	bounded, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	tally, err := reconcileRunner(f, &scriptedStatus{outcome: domain.OutcomeFailed}).Execute(bounded)
	if err != nil || tally.Claimed != 0 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
}

func TestALatePaidAnswerAfterReconcileExpiredAndTheBookingWasCancelledIsRefunded(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	tap := common.TapOutbox(t, f.pool)
	booking := f.overduePending(t, "cs_1")
	f.run(t, reconcileRunner(f, &scriptedStatus{outcome: domain.OutcomeExpired}))
	if _, err := f.cancel.Execute(ctx, cancelledFor(booking)); err != nil {
		t.Fatal(err)
	}
	repo := postgres.New()
	var id uuid.UUID
	if err := f.pool.QueryRow(ctx, `SELECT id FROM payments WHERE booking_id = $1`, booking).Scan(&id); err != nil {
		t.Fatal(err)
	}
	tx, err := f.pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	payment, err := repo.GetPayment(ctx, tx, id)
	_ = tx.Rollback(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := usecase.NewHandleProviderEventUseCase(f.pool, repo).SettleQueried(ctx, payment, domain.ProviderStatus{Outcome: domain.OutcomePaid}); err != nil {
		t.Fatal(err)
	}
	if got := f.reconcileRow(t, booking); got.status != "succeeded" || got.refund != "pending" || len(tap.Events()) != 0 {
		t.Fatalf("row %+v events %v", got, tap.Types())
	}
}

func TestTheVNPayQueryAsksWithTheCreateDateTheSessionWasSignedWith(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	queried := make(chan string, 8)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]string
		_ = json.NewDecoder(r.Body).Decode(&body)
		select {
		case queried <- body["vnp_TransactionDate"]:
		default:
		}
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	signedAt := time.Now().Add(-time.Hour)
	provider := vnpay.New(vnpay.Config{
		TmnCode: "TMN", HashSecret: uuid.NewString(), PayURL: "https://pay.test/pay", APIURL: srv.URL,
		Now:  func() time.Time { return signedAt },
		HTTP: httpx.Options{MaxAttempts: 1, BreakerThreshold: 50, Timeout: time.Second},
	})

	ev := requestedFor(uuid.New())
	if _, err := f.payable.Execute(ctx, ev); err != nil {
		t.Fatal(err)
	}
	created, err := usecase.NewCreatePaymentUseCase(f.pool, postgres.New(), registry{provider}, "https://shop.test/return").
		Execute(ctx, usecase.CreatePaymentInput{UserID: ev.UserID, BookingID: ev.BookingID, Method: "vnpay"})
	if err != nil {
		t.Fatal(err)
	}
	redirect, err := url.Parse(created.RedirectURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(ctx, `UPDATE payments SET session_expires_at = now() - interval '1 minute' WHERE booking_id = $1`, ev.BookingID); err != nil {
		t.Fatal(err)
	}
	f.run(t, reconcileRunner(f, provider))

	select {
	case got := <-queried:
		if want := redirect.Query().Get("vnp_CreateDate"); want == "" || got != want {
			t.Fatalf("queried with %q, session signed with %q", got, want)
		}
	default:
		t.Fatal("the provider was never queried")
	}
}

func TestAVNPayAttemptWithNoStoredCreateDateBacksOffWithoutAQuery(t *testing.T) {
	f := newFixture(t)
	booking := f.overduePending(t, "ref")
	if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET method = 'vnpay' WHERE booking_id = $1`, booking); err != nil {
		t.Fatal(err)
	}
	asked := make(chan struct{}, 1)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		select {
		case asked <- struct{}{}:
		default:
		}
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer srv.Close()
	f.run(t, reconcileRunner(f, vnpayAgainst(srv, uuid.NewString())))
	want := reconcileRow{status: "pending", refund: "none", attempts: 1, nextInFuture: true}
	if got := f.reconcileRow(t, booking); got != want || len(asked) != 0 {
		t.Fatalf("row %+v, provider asked %d times", got, len(asked))
	}
}

func TestReconcilingFindsMoneyPaidOnAClosedAttemptAndStopsAskingOnceAnswered(t *testing.T) {
	tests := []struct {
		name             string
		status, reason   string
		outcome          domain.ProviderOutcome
		want, wantRefund string
		wantEvents       int
		wantQueries      int
	}{
		{"cancelled and paid is refunded", "cancelled", domain.FailureBookingCancelled, domain.OutcomePaid, "succeeded", "pending", 0, 1},
		{"expired after cancellation and paid is refunded", "expired", domain.FailureBookingCancelled, domain.OutcomePaid, "succeeded", "pending", 0, 1},
		{"expired with no conflict and paid confirms", "expired", domain.FailureProviderExpired, domain.OutcomePaid, "succeeded", "none", 1, 1},
		{"cancelled and unpaid is asked once", "cancelled", domain.FailureBookingCancelled, domain.OutcomeExpired, "cancelled", "none", 0, 1},
		{"cancelled and still pending waits for the backoff", "cancelled", domain.FailureBookingCancelled, domain.OutcomePending, "cancelled", "none", 0, 1},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			f := newFixture(t)
			tap := common.TapOutbox(t, f.pool)
			booking := f.overduePending(t, "cs_1")
			if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET status = $2, failure_reason = $3 WHERE booking_id = $1`, booking, tc.status, tc.reason); err != nil {
				t.Fatal(err)
			}
			prov := &scriptedStatus{outcome: tc.outcome}
			uc := reconcileRunner(f, prov)

			f.run(t, uc)
			f.run(t, uc)

			got := f.reconcileRow(t, booking)
			if got.status != tc.want || got.refund != tc.wantRefund || len(tap.Events()) != tc.wantEvents || prov.queries() != tc.wantQueries {
				t.Fatalf("row %+v events %v queries %d", got, tap.Types(), prov.queries())
			}
		})
	}
}

func TestAnAttemptExpiredWhileTheProviderStillSaysPendingIsAskedAgainLater(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	booking := f.overduePending(t, "cs_1")
	prov := &scriptedStatus{outcome: domain.OutcomePending}
	prov.expireErr = domain.ErrNotSupported
	uc := reconcileRunner(f, prov)
	f.run(t, uc)
	f.run(t, uc)
	if got := f.reconcileRow(t, booking); got.status != "expired" || got.attempts != 1 || prov.queries() != 1 {
		t.Fatalf("row %+v queries %d", got, prov.queries())
	}

	if _, err := f.pool.Exec(ctx, `UPDATE payments SET next_check_at = now() - interval '1 second' WHERE booking_id = $1`, booking); err != nil {
		t.Fatal(err)
	}
	prov.outcome = domain.OutcomePaid
	f.run(t, uc)
	if got := f.reconcileRow(t, booking); got.status != "succeeded" {
		t.Fatalf("row %+v", got)
	}
}
