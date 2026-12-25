package usecase_test

import (
	"context"
	"errors"
	"net/url"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type scriptedProvider struct {
	domain.PaymentProvider
	err   error
	event domain.WebhookEvent
	ask   uuid.UUID
}

func (p *scriptedProvider) ParseWebhook(_ domain.WebhookRequest, amountOf domain.AmountLookup) (domain.WebhookEvent, error) {
	if p.err != nil {
		return domain.WebhookEvent{}, p.err
	}
	if p.ask != uuid.Nil {
		if _, found := amountOf(p.ask); !found {
			return domain.WebhookEvent{}, domain.ErrUnknownPayment
		}
	}
	return p.event, nil
}

func pendingAttempt() domain.Payment {
	hold := time.Now().UTC().Add(10 * time.Minute)
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), UserID: uuid.New(), TicketedEventID: uuid.New(),
		AmountMinor: 500000, Currency: "VND", Status: domain.StatusPending, Attempt: 1, HoldExpiresAt: &hold,
		Method: domain.MethodCard, RefundStatus: domain.RefundNone,
	}
}

func run(t *testing.T, db *FakeDB, repo *MockRepository, provider *scriptedProvider) (usecase.HandleProviderEventResult, error) {
	t.Helper()
	return usecase.NewHandleProviderEventUseCase(db, repo).Execute(context.Background(), usecase.HandleProviderEventInput{
		Provider: provider,
		Method:   domain.MethodCard,
		Request:  domain.WebhookRequest{Query: url.Values{}},
	})
}

func TestARejectedWebhookNeverOpensATransaction(t *testing.T) {
	for _, rejection := range []error{domain.ErrInvalidSignature, domain.ErrAmountMismatch, domain.ErrMalformedWebhook, domain.ErrNotConfigured} {
		db := &FakeDB{}
		_, err := run(t, db, NewMockRepository(gomock.NewController(t)), &scriptedProvider{err: rejection})
		if !errors.Is(err, rejection) || db.Begun() {
			t.Fatalf("%v: err=%v begun=%v", rejection, err, db.Begun())
		}
	}
}

func TestAPaymentOfAnotherMethodIsUnknownToTheWebhook(t *testing.T) {
	p := pendingAttempt()
	p.Method = domain.MethodVNPay
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)

	_, err := run(t, db, repo, &scriptedProvider{ask: p.ID})
	if !errors.Is(err, domain.ErrUnknownPayment) {
		t.Fatalf("err=%v", err)
	}
	if got := db.Calls(); len(got) != 2 || got[1] != "commit" || !db.ReadOnly() {
		t.Fatalf("calls %v readOnly=%v", got, db.ReadOnly())
	}
}

func TestASuccessLocksTheBookingThenSettlesAndPublishesInOneTransaction(t *testing.T) {
	p := pendingAttempt()
	ev := domain.WebhookEvent{Key: "evt_1", PaymentID: p.ID, Outcome: domain.OutcomePaid, Amount: p.AmountMinor, TransactionNo: "14000001"}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))

	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	gomock.InOrder(
		repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil),
		repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), domain.ProviderEventID("evt_1")).Return(false, nil),
		repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), p.BookingID).Return([]domain.Payment{p}, nil),
		repo.EXPECT().SettleAttempt(gomock.Any(), gomock.Any(), p.ID, false, "14000001", gomock.Any()).DoAndReturn(
			func(_ context.Context, tx pgx.Tx, _ uuid.UUID, _ bool, _ string, _ time.Time) (bool, error) {
				if db.ReadOnly() || !db.IsCurrentTx(tx) {
					t.Fatal("settle ran outside the write transaction")
				}
				return true, nil
			}),
		repo.EXPECT().WriteOutbox(gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
			func(_ context.Context, _ pgx.Tx, e domain.OutboxEvent) error {
				sent, ok := e.(domain.PaymentSucceeded)
				if !ok || sent.BookingID != p.BookingID || sent.PaymentID != p.ID || sent.AmountMinor != p.AmountMinor || sent.Method != "card" {
					t.Fatalf("unexpected event %+v", e)
				}
				return nil
			}),
	)

	res, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev})
	if err != nil || res.Status != usecase.WebhookApplied {
		t.Fatalf("res=%+v err=%v", res, err)
	}
	calls := db.Calls()
	if calls[len(calls)-1] != "commit" {
		t.Fatalf("calls %v", calls)
	}
}

func TestAReplayedEventChangesNothingAndStillCommits(t *testing.T) {
	p := pendingAttempt()
	ev := domain.WebhookEvent{Key: "evt_1", PaymentID: p.ID, Outcome: domain.OutcomePaid, Amount: p.AmountMinor}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), domain.ProviderEventID("evt_1")).Return(true, nil)

	res, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev})
	if err != nil || res.Status != usecase.WebhookReplayed || !db.Committed() {
		t.Fatalf("res=%+v err=%v committed=%v", res, err, db.Committed())
	}
}

func TestALateSuccessForACancelledAttemptIsStoredForRefundWithoutAnEvent(t *testing.T) {
	p := pendingAttempt()
	p.Status = domain.StatusCancelled
	ev := domain.WebhookEvent{Key: "evt_late", PaymentID: p.ID, Outcome: domain.OutcomePaid, Amount: p.AmountMinor}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), p.BookingID).Return([]domain.Payment{p}, nil)
	repo.EXPECT().SettleAttempt(gomock.Any(), gomock.Any(), p.ID, true, gomock.Any(), gomock.Any()).Return(true, nil)

	if _, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev}); err != nil || !db.Committed() {
		t.Fatalf("err=%v committed=%v", err, db.Committed())
	}
}

func TestAFailedOutcomeMarksThePendingAttemptFailedAndPublishesNothing(t *testing.T) {
	p := pendingAttempt()
	ev := domain.WebhookEvent{Key: "evt_fail", PaymentID: p.ID, Outcome: domain.OutcomeExpired, Amount: p.AmountMinor}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), p.BookingID).Return([]domain.Payment{p}, nil)
	repo.EXPECT().FailPendingAttempt(gomock.Any(), gomock.Any(), p.ID, domain.FailureProviderExpired, gomock.Any()).Return(true, nil)

	if _, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev}); err != nil || !db.Committed() {
		t.Fatalf("err=%v committed=%v", err, db.Committed())
	}
}

func TestAnUnrelatedProviderEventIsRecordedAsProcessedWithoutLockingAnything(t *testing.T) {
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), domain.ProviderEventID("evt_other")).Return(false, nil)

	res, err := run(t, db, repo, &scriptedProvider{event: domain.WebhookEvent{Key: "evt_other", Outcome: domain.OutcomePending}})
	if err != nil || res.Status != usecase.WebhookIgnored || !db.Committed() {
		t.Fatalf("res=%+v err=%v committed=%v", res, err, db.Committed())
	}
}

func TestAFailureInsideTheTransactionRollsBackAndSurfaces(t *testing.T) {
	p := pendingAttempt()
	ev := domain.WebhookEvent{Key: "evt_1", PaymentID: p.ID, Outcome: domain.OutcomePaid, Amount: p.AmountMinor}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	boom := &domain.RepositoryError{Err: errors.New("down")}
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), p.BookingID).Return([]domain.Payment{p}, nil)
	repo.EXPECT().SettleAttempt(gomock.Any(), gomock.Any(), p.ID, false, gomock.Any(), gomock.Any()).Return(true, nil)
	repo.EXPECT().WriteOutbox(gomock.Any(), gomock.Any(), gomock.Any()).Return(boom)

	_, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev})
	var re *domain.RepositoryError
	if !errors.As(err, &re) {
		t.Fatalf("err=%v", err)
	}
	calls := db.Calls()
	if calls[len(calls)-1] != "rollback" {
		t.Fatalf("calls %v", calls)
	}
}

func TestASettlementThatMatchesNoAttemptRollsBackBeforeTheOutboxRow(t *testing.T) {
	p := pendingAttempt()
	ev := domain.WebhookEvent{Key: "evt_1", PaymentID: p.ID, Outcome: domain.OutcomePaid, Amount: p.AmountMinor}
	db := &FakeDB{}
	repo := NewMockRepository(gomock.NewController(t))
	repo.EXPECT().GetPayment(gomock.Any(), gomock.Any(), p.ID).Return(p, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
	repo.EXPECT().ListAttemptsForBooking(gomock.Any(), gomock.Any(), p.BookingID).Return([]domain.Payment{p}, nil)
	repo.EXPECT().SettleAttempt(gomock.Any(), gomock.Any(), p.ID, false, gomock.Any(), gomock.Any()).Return(false, nil)

	_, err := run(t, db, repo, &scriptedProvider{ask: p.ID, event: ev})
	calls := db.Calls()
	if err == nil || calls[len(calls)-1] != "rollback" {
		t.Fatalf("err=%v calls=%v", err, calls)
	}
}
