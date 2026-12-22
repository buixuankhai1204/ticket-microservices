package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

func requested() domain.BookingPaymentRequested {
	return domain.BookingPaymentRequested{
		EventID: uuid.New(), BookingID: uuid.New(), UserID: uuid.New(), TicketedEventID: uuid.New(),
		AmountMinor: 500000, Currency: "VND", HoldExpiresAt: time.Now().Add(10 * time.Minute),
	}
}

func cancelled() domain.BookingCancelled {
	return domain.BookingCancelled{EventID: uuid.New(), BookingID: uuid.New(), UserID: uuid.New(), TicketedEventID: uuid.New()}
}

func TestRecordPayableLocksTheBookingThenInsertsAttemptOneAndCommitsLast(t *testing.T) {
	ctrl := gomock.NewController(t)
	repo := NewMockRepository(ctrl)
	db := &FakeDB{}
	ev := requested()

	gomock.InOrder(
		repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(false, nil),
		repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), ev.BookingID).Return(nil),
		repo.EXPECT().InsertPayment(gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
			func(_ context.Context, tx pgx.Tx, p domain.Payment) (bool, error) {
				if !db.IsCurrentTx(tx) {
					t.Fatal("insert ran outside the use case transaction")
				}
				if p.Status != domain.StatusPayable || p.Attempt != 1 || p.AmountMinor != ev.AmountMinor {
					t.Fatalf("unexpected payable %+v", p)
				}
				return true, nil
			}),
	)

	already, err := usecase.NewRecordPayableUseCase(db, repo).Execute(context.Background(), ev)
	if err != nil || already {
		t.Fatalf("already=%v err=%v", already, err)
	}
	if got := db.Calls(); len(got) != 2 || got[0] != "begin" || got[1] != "commit" {
		t.Fatalf("calls %v", got)
	}
}

func TestRecordPayableRejectsAnAmountOfZeroBeforeOpeningATransaction(t *testing.T) {
	ev := requested()
	ev.AmountMinor = 0
	db := &FakeDB{}
	_, err := usecase.NewRecordPayableUseCase(db, NewMockRepository(gomock.NewController(t))).Execute(context.Background(), ev)
	if !errors.Is(err, domain.ErrInvalidPayment) || db.Begun() {
		t.Fatalf("err=%v begun=%v", err, db.Begun())
	}
}

func TestCancelForBookingAttemptsDecideBetweenTombstoneAndCancelling(t *testing.T) {
	tests := []struct {
		name        string
		hasAttempts bool
		expect      func(repo *MockRepository, ev domain.BookingCancelled)
	}{
		{"no attempt yet inserts a cancelled tombstone", false, func(repo *MockRepository, ev domain.BookingCancelled) {
			repo.EXPECT().InsertPayment(gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
				func(_ context.Context, _ pgx.Tx, p domain.Payment) (bool, error) {
					if p.Status != domain.StatusCancelled || p.AmountMinor != 0 || p.Attempt != 1 || p.FailureReason != domain.FailureBookingCancelled {
						t.Fatalf("unexpected tombstone %+v", p)
					}
					return true, nil
				})
		}},
		{"existing attempts are cancelled and a paid one is marked for refund", true, func(repo *MockRepository, ev domain.BookingCancelled) {
			gomock.InOrder(
				repo.EXPECT().CancelOpenAttempts(gomock.Any(), gomock.Any(), ev.BookingID, gomock.Any()).Return(int64(1), nil),
				repo.EXPECT().MarkSucceededForRefund(gomock.Any(), gomock.Any(), ev.BookingID, gomock.Any()).Return(int64(1), nil),
			)
		}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			repo := NewMockRepository(gomock.NewController(t))
			db := &FakeDB{}
			ev := cancelled()
			gomock.InOrder(
				repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(false, nil),
				repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), ev.BookingID).Return(nil),
				repo.EXPECT().HasAttempts(gomock.Any(), gomock.Any(), ev.BookingID).Return(tc.hasAttempts, nil),
			)
			tc.expect(repo, ev)
			if _, err := usecase.NewCancelForBookingUseCase(db, repo, "VND").Execute(context.Background(), ev); err != nil {
				t.Fatal(err)
			}
			if !db.Committed() {
				t.Fatal("not committed")
			}
		})
	}
}

func TestADuplicateEventCommitsAndChangesNothing(t *testing.T) {
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	ev := cancelled()
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(true, nil)
	already, err := usecase.NewCancelForBookingUseCase(db, repo, "VND").Execute(context.Background(), ev)
	if err != nil || !already || !db.Committed() {
		t.Fatalf("already=%v err=%v committed=%v", already, err, db.Committed())
	}
}

func TestAFailedStepRollsBackWithoutCommitting(t *testing.T) {
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	ev := requested()
	boom := &domain.RepositoryError{Err: errors.New("boom")}
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(false, nil)
	repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), ev.BookingID).Return(boom)
	if _, err := usecase.NewRecordPayableUseCase(db, repo).Execute(context.Background(), ev); !errors.Is(err, boom) {
		t.Fatalf("err=%v", err)
	}
	if db.Committed() {
		t.Fatal("committed after failure")
	}
}

func TestAFailedCommitOnTheDuplicatePathIsARepositoryErrorSoItIsRetried(t *testing.T) {
	commitFailure := errors.New("connection reset")
	run := map[string]func(db *FakeDB, repo *MockRepository) error{
		"record payable": func(db *FakeDB, repo *MockRepository) error {
			ev := requested()
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(true, nil)
			_, err := usecase.NewRecordPayableUseCase(db, repo).Execute(context.Background(), ev)
			return err
		},
		"cancel for booking": func(db *FakeDB, repo *MockRepository) error {
			ev := cancelled()
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), ev.EventID).Return(true, nil)
			_, err := usecase.NewCancelForBookingUseCase(db, repo, "VND").Execute(context.Background(), ev)
			return err
		},
	}
	for name, fn := range run {
		t.Run(name, func(t *testing.T) {
			db := &FakeDB{CommitErr: commitFailure}
			err := fn(db, NewMockRepository(gomock.NewController(t)))
			var repoErr *domain.RepositoryError
			if !errors.As(err, &repoErr) || !errors.Is(err, commitFailure) {
				t.Fatalf("err=%v, want a RepositoryError wrapping the commit failure", err)
			}
		})
	}
}
