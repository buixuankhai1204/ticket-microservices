package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type refundProvider struct {
	fakeProvider
	ref        string
	err        error
	refundedIn []bool
}

func (p *refundProvider) Refund(_ context.Context, req domain.RefundRequest) (string, error) {
	p.refundedIn = append(p.refundedIn, p.db.Begun() && !p.db.Committed())
	return p.ref, p.err
}

var refundSettings = usecase.RefundSettings{BatchSize: 10, MaxAttempts: 3, StaleAfter: 5 * time.Minute}

func claimed(attempts int) domain.Payment {
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), Method: domain.MethodCard, ProviderRef: "cs_1", AmountMinor: 500000,
		Status: domain.StatusSucceeded, RefundStatus: domain.RefundRefunding, RefundAttempts: attempts,
	}
}

func refundFixture(t *testing.T, prov *refundProvider) (*FakeDB, *MockRepository, *usecase.RunRefundsUseCase) {
	t.Helper()
	db := &FakeDB{}
	prov.db = db
	repo := NewMockRepository(gomock.NewController(t))
	return db, repo, usecase.NewRunRefundsUseCase(db, repo, fakeRegistry{prov}, refundSettings)
}

func TestRefundJobClaimsUnderTheLockCallsTheProviderAfterCommitThenRecordsRefunded(t *testing.T) {
	prov := &refundProvider{ref: "re_1"}
	db, repo, uc := refundFixture(t, prov)
	p := claimed(0)

	gomock.InOrder(
		repo.EXPECT().TryRefundLock(gomock.Any(), gomock.Any()).Return(true, nil),
		repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(int64(1), nil),
		repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), 10).Return([]domain.Payment{p}, nil),
		repo.EXPECT().MarkRefunded(gomock.Any(), gomock.Any(), p.ID, "re_1", gomock.Any()).Return(true, nil),
	)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Refunded != 1 || tally.Requeued != 1 || tally.Claimed != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
	if len(prov.refundedIn) != 1 || prov.refundedIn[0] {
		t.Fatalf("provider was called inside a transaction: %v", prov.refundedIn)
	}
	want := []string{"begin", "commit", "begin", "commit"}
	if got := db.Calls(); len(got) != len(want) {
		t.Fatalf("calls %v, want %v", got, want)
	}
}

func TestRefundJobDoesNothingWhenAnotherInstanceHoldsTheLock(t *testing.T) {
	prov := &refundProvider{}
	db, repo, uc := refundFixture(t, prov)
	repo.EXPECT().TryRefundLock(gomock.Any(), gomock.Any()).Return(false, nil)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Claimed != 0 || len(prov.refundedIn) != 0 || !db.Committed() {
		t.Fatalf("tally %+v err %v calls %v", tally, err, db.Calls())
	}
}

func TestRefundJobRecordsEachFailureKindAfterTheProviderAnswers(t *testing.T) {
	tests := []struct {
		name       string
		attempts   int
		err        error
		wantStatus domain.RefundStatus
		wantTally  usecase.RefundTally
	}{
		{"transient goes back to pending with a count", 0, &domain.ProviderError{Transient: true, Reason: "503"}, domain.RefundPending, usecase.RefundTally{Claimed: 1, Retrying: 1}},
		{"permanent rejection fails", 0, &domain.ProviderError{Reason: "no"}, domain.RefundFailed, usecase.RefundTally{Claimed: 1, Failed: 1}},
		{"the last transient failure exhausts the refund", 2, &domain.ProviderError{Transient: true, Reason: "503"}, domain.RefundFailed, usecase.RefundTally{Claimed: 1, Failed: 1}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			prov := &refundProvider{err: tc.err}
			_, repo, uc := refundFixture(t, prov)
			p := claimed(tc.attempts)
			repo.EXPECT().TryRefundLock(gomock.Any(), gomock.Any()).Return(true, nil)
			repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(int64(0), nil)
			repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{p}, nil)
			repo.EXPECT().ApplyRefundFailure(gomock.Any(), gomock.Any(), p.ID, gomock.Any(), gomock.Any()).DoAndReturn(
				func(_ context.Context, _ any, _ uuid.UUID, d domain.RefundDecision, _ time.Time) (bool, error) {
					if d.Status != tc.wantStatus || d.Attempts != tc.attempts+1 {
						t.Fatalf("decision %+v", d)
					}
					return true, nil
				})

			tally, err := uc.Execute(context.Background())
			if err != nil || tally != tc.wantTally {
				t.Fatalf("tally %+v err %v", tally, err)
			}
		})
	}
}

func TestRefundJobLeavesTheRowRefundingWhenShutdownInterruptsTheProviderCall(t *testing.T) {
	prov := &refundProvider{err: context.Canceled}
	_, repo, uc := refundFixture(t, prov)
	ctx, cancel := context.WithCancel(context.Background())
	p := claimed(0)
	repo.EXPECT().TryRefundLock(gomock.Any(), gomock.Any()).Return(true, nil)
	repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(int64(0), nil)
	repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).DoAndReturn(
		func(context.Context, any, time.Time, int) ([]domain.Payment, error) {
			cancel()
			return []domain.Payment{p}, nil
		})

	tally, err := uc.Execute(ctx)
	if err != nil || tally.Abandoned != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
}

func TestRefundJobStopsWithoutCallingTheProviderWhenTheClaimFails(t *testing.T) {
	prov := &refundProvider{}
	db, repo, uc := refundFixture(t, prov)
	boom := &domain.RepositoryError{Err: errors.New("down")}
	repo.EXPECT().TryRefundLock(gomock.Any(), gomock.Any()).Return(true, nil)
	repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(int64(0), boom)

	if _, err := uc.Execute(context.Background()); !errors.Is(err, boom) || db.Committed() || len(prov.refundedIn) != 0 {
		t.Fatalf("err %v calls %v", err, db.Calls())
	}
}
