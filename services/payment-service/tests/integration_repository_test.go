//go:build integration

package tests

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/tests/common"
)

type fixture struct {
	pool    *pgxpool.Pool
	payable *usecase.RecordPayableUseCase
	cancel  *usecase.CancelForBookingUseCase
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	pool := common.NewDatabase(t)
	repo := postgres.New()
	return &fixture{
		pool:    pool,
		payable: usecase.NewRecordPayableUseCase(pool, repo),
		cancel:  usecase.NewCancelForBookingUseCase(pool, repo, "VND"),
	}
}

func requestedFor(bookingID uuid.UUID) domain.BookingPaymentRequested {
	return domain.BookingPaymentRequested{
		EventID: uuid.New(), BookingID: bookingID, UserID: uuid.New(), TicketedEventID: uuid.New(),
		AmountMinor: 750000, Currency: "VND", HoldExpiresAt: time.Now().Add(10 * time.Minute),
	}
}

func cancelledFor(bookingID uuid.UUID) domain.BookingCancelled {
	return domain.BookingCancelled{EventID: uuid.New(), BookingID: bookingID, UserID: uuid.New(), TicketedEventID: uuid.New()}
}

type row struct {
	status, refund, reason string
	amount                 int64
	attempt                int
}

func (f *fixture) rows(t *testing.T, bookingID uuid.UUID) []row {
	t.Helper()
	rs, err := f.pool.Query(context.Background(),
		`SELECT status, refund_status, COALESCE(failure_reason, ''), amount_minor, attempt
		 FROM payments WHERE booking_id = $1 ORDER BY attempt`, bookingID)
	if err != nil {
		t.Fatal(err)
	}
	defer rs.Close()
	var out []row
	for rs.Next() {
		var r row
		if err := rs.Scan(&r.status, &r.refund, &r.reason, &r.amount, &r.attempt); err != nil {
			t.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

func (f *fixture) setStatus(t *testing.T, bookingID uuid.UUID, status string) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(), `UPDATE payments SET status = $2 WHERE booking_id = $1`, bookingID, status); err != nil {
		t.Fatal(err)
	}
}

func TestTheSamePaymentRequestTwiceOrUnderTwoEventIdsLeavesOneAttemptOneRow(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	booking := uuid.New()
	ev := requestedFor(booking)

	if already, err := f.payable.Execute(ctx, ev); err != nil || already {
		t.Fatalf("first: already=%v err=%v", already, err)
	}
	if already, err := f.payable.Execute(ctx, ev); err != nil || !already {
		t.Fatalf("redelivery: already=%v err=%v", already, err)
	}
	if _, err := f.payable.Execute(ctx, requestedFor(booking)); err != nil {
		t.Fatal(err)
	}

	got := f.rows(t, booking)
	if len(got) != 1 || got[0].status != "payable" || got[0].attempt != 1 || got[0].amount != 750000 {
		t.Fatalf("rows %+v, want one payable attempt 1", got)
	}
}

func TestACancellationBeforeTheRequestLeavesOnlyAZeroAmountTombstone(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	booking := uuid.New()

	if _, err := f.cancel.Execute(ctx, cancelledFor(booking)); err != nil {
		t.Fatal(err)
	}
	if _, err := f.payable.Execute(ctx, requestedFor(booking)); err != nil {
		t.Fatal(err)
	}

	got := f.rows(t, booking)
	if len(got) != 1 || got[0].status != "cancelled" || got[0].amount != 0 || got[0].reason != "booking_cancelled" {
		t.Fatalf("rows %+v, want one cancelled tombstone", got)
	}
}

func TestCancellingEachStartingStateEndsAsTheRequirementStates(t *testing.T) {
	tests := []struct {
		from       string
		wantStatus string
		wantRefund string
		wantReason string
	}{
		{"payable", "cancelled", "none", "booking_cancelled"},
		{"pending", "cancelled", "none", "booking_cancelled"},
		{"failed", "cancelled", "none", "booking_cancelled"},
		{"succeeded", "succeeded", "pending", ""},
		{"expired", "expired", "none", ""},
	}
	for _, tc := range tests {
		t.Run(tc.from, func(t *testing.T) {
			f := newFixture(t)
			ctx := context.Background()
			booking := uuid.New()
			if _, err := f.payable.Execute(ctx, requestedFor(booking)); err != nil {
				t.Fatal(err)
			}
			f.setStatus(t, booking, tc.from)

			ev := cancelledFor(booking)
			if _, err := f.cancel.Execute(ctx, ev); err != nil {
				t.Fatal(err)
			}
			if already, err := f.cancel.Execute(ctx, ev); err != nil || !already {
				t.Fatalf("redelivery: already=%v err=%v", already, err)
			}

			got := f.rows(t, booking)
			if len(got) != 1 || got[0].status != tc.wantStatus || got[0].refund != tc.wantRefund || got[0].reason != tc.wantReason {
				t.Fatalf("rows %+v, want %s/%s/%s", got, tc.wantStatus, tc.wantRefund, tc.wantReason)
			}
		})
	}
}

func TestACancellationAndARequestRacingEndWithOneCancelledRowWhicheverRunsFirst(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()

	for i := 0; i < 15; i++ {
		booking := uuid.New()
		var wg sync.WaitGroup
		var errs [2]error
		wg.Add(2)
		go func() {
			defer wg.Done()
			_, errs[0] = f.payable.Execute(ctx, requestedFor(booking))
		}()
		go func() {
			defer wg.Done()
			_, errs[1] = f.cancel.Execute(ctx, cancelledFor(booking))
		}()
		wg.Wait()
		if errs[0] != nil || errs[1] != nil {
			t.Fatalf("errors %v", errs)
		}
		got := f.rows(t, booking)
		if len(got) != 1 || got[0].status != "cancelled" {
			t.Fatalf("iteration %d: rows %+v, want one cancelled row", i, got)
		}
	}
}

func TestADatabaseRuleViolationKeepsItsSQLSTATEForTheConsumerToClassify(t *testing.T) {
	f := newFixture(t)
	ev := requestedFor(uuid.New())
	p, err := domain.NewPayable(ev, time.Now())
	if err != nil {
		t.Fatal(err)
	}
	p.AmountMinor = -1

	tx, err := f.pool.Begin(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	_, err = postgres.New().InsertPayment(context.Background(), tx, *p)

	var repoErr *domain.RepositoryError
	var pgErr *pgconn.PgError
	if !errors.As(err, &repoErr) || !errors.As(err, &pgErr) || pgErr.Code != "23514" {
		t.Fatalf("err=%v, want a repository error carrying 23514", err)
	}
}

func TestTheOnlyLiveAttemptIndexRefusesASecondPendingAttempt(t *testing.T) {
	f := newFixture(t)
	booking := uuid.New()
	for attempt := 1; attempt <= 2; attempt++ {
		_, err := f.pool.Exec(context.Background(),
			`INSERT INTO payments (booking_id, user_id, ticketed_event_id, amount_minor, currency, status, attempt)
			 VALUES ($1, $2, $3, 1000, 'VND', 'pending', $4)`, booking, uuid.New(), uuid.New(), attempt)
		if attempt == 1 && err != nil {
			t.Fatal(err)
		}
		if attempt == 2 {
			var pgErr *pgconn.PgError
			if !errors.As(err, &pgErr) || pgErr.Code != "23505" {
				t.Fatalf("second pending attempt err=%v, want unique violation", err)
			}
		}
	}
}
