package usecase_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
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

type recordingLog struct{ warns []string }

func (l *recordingLog) Info(string, ...any)  {}
func (l *recordingLog) Error(string, ...any) {}
func (l *recordingLog) Warn(msg string, args ...any) {
	l.warns = append(l.warns, fmt.Sprint(append([]any{msg}, args...)...))
}
func (l *recordingLog) With(...any) logger.Logger { return l }

type fakeLocker struct {
	refuse   bool
	unlocked int
}

func (l *fakeLocker) TryLock(context.Context, int64) (func(), bool, error) {
	if l.refuse {
		return nil, false, nil
	}
	return func() { l.unlocked++ }, true, nil
}

var refundSettings = usecase.RefundSettings{BatchSize: 10, MaxAttempts: 3, StaleAfter: 5 * time.Minute}

func claimed(attempts int) domain.Payment {
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), Method: domain.MethodCard, ProviderRef: "cs_1", AmountMinor: 500000,
		Status: domain.StatusSucceeded, RefundStatus: domain.RefundRefunding, RefundAttempts: attempts,
	}
}

func refundFixture(t *testing.T, prov *refundProvider) (*FakeDB, *MockRepository, *usecase.RunRefundsUseCase) {
	db, repo, _, uc := refundFixtureWithLocker(t, prov, &fakeLocker{})
	return db, repo, uc
}

func refundFixtureWithLocker(t *testing.T, prov *refundProvider, locker *fakeLocker) (*FakeDB, *MockRepository, *fakeLocker, *usecase.RunRefundsUseCase) {
	t.Helper()
	db := &FakeDB{}
	prov.db = db
	repo := NewMockRepository(gomock.NewController(t))
	return db, repo, locker, usecase.NewRunRefundsUseCase(db, repo, locker, fakeRegistry{prov}, refundSettings, &recordingLog{})
}

func expectClaim(repo *MockRepository, claimedRows ...domain.Payment) {
	repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), 3).Return(int64(0), nil)
	repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(claimedRows, nil)
}

func expectHeartbeat(repo *MockRepository, p domain.Payment, still bool) {
	repo.EXPECT().HeartbeatRefund(gomock.Any(), gomock.Any(), p.ID, gomock.Any()).Return(still, nil)
}

func TestRefundJobClaimsUnderTheLockCallsTheProviderAfterCommitThenRecordsRefunded(t *testing.T) {
	prov := &refundProvider{ref: "re_1"}
	db, repo, uc := refundFixture(t, prov)
	p := claimed(0)

	gomock.InOrder(
		repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), 3).Return(int64(1), nil),
		repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), 10).Return([]domain.Payment{p}, nil),
		repo.EXPECT().HeartbeatRefund(gomock.Any(), gomock.Any(), p.ID, gomock.Any()).Return(true, nil),
		repo.EXPECT().MarkRefunded(gomock.Any(), gomock.Any(), p.ID, "re_1", gomock.Any()).Return(true, nil),
	)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Refunded != 1 || tally.Requeued != 1 || tally.Claimed != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
	if len(prov.refundedIn) != 1 || prov.refundedIn[0] {
		t.Fatalf("provider was called inside a transaction: %v", prov.refundedIn)
	}
	want := []string{"begin", "commit", "begin", "commit", "begin", "commit"}
	if got := db.Calls(); len(got) != len(want) {
		t.Fatalf("calls %v, want %v", got, want)
	}
}

func TestRefundJobDoesNothingWhenAnotherInstanceHoldsTheLock(t *testing.T) {
	prov := &refundProvider{}
	db, _, _, uc := refundFixtureWithLocker(t, prov, &fakeLocker{refuse: true})

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Claimed != 0 || len(prov.refundedIn) != 0 || db.Begun() {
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
			expectClaim(repo, p)
			expectHeartbeat(repo, p, true)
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

func TestRefundJobFinishesAndRecordsTheCallInFlightWhenShutdownArrives(t *testing.T) {
	prov := &refundProvider{ref: "re_1"}
	_, repo, uc := refundFixture(t, prov)
	ctx, cancel := context.WithCancel(context.Background())
	first, second := claimed(0), claimed(0)
	repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), 3).Return(int64(0), nil)
	repo.EXPECT().ClaimDueRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return([]domain.Payment{first, second}, nil)
	expectHeartbeat(repo, first, true)
	repo.EXPECT().MarkRefunded(gomock.Any(), gomock.Any(), first.ID, "re_1", gomock.Any()).DoAndReturn(
		func(ctx context.Context, _ any, _ uuid.UUID, _ string, _ time.Time) (bool, error) {
			cancel()
			if ctx.Err() != nil {
				t.Fatal("the result was recorded on a cancelled context")
			}
			return true, nil
		})

	tally, err := uc.Execute(ctx)
	if err != nil || tally.Refunded != 1 || tally.Abandoned != 1 || len(prov.refundedIn) != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
}

func TestRefundJobSkipsARowAnotherWorkerTookBackAndWarnsAboutARefundItCouldNotRecord(t *testing.T) {
	prov := &refundProvider{ref: "re_1"}
	db := &FakeDB{}
	prov.db = db
	repo := NewMockRepository(gomock.NewController(t))
	log := &recordingLog{}
	uc := usecase.NewRunRefundsUseCase(db, repo, &fakeLocker{}, fakeRegistry{prov}, refundSettings, log)
	taken, lost := claimed(0), claimed(0)
	expectClaim(repo, taken, lost)
	expectHeartbeat(repo, taken, false)
	expectHeartbeat(repo, lost, true)
	repo.EXPECT().MarkRefunded(gomock.Any(), gomock.Any(), lost.ID, "re_1", gomock.Any()).Return(false, nil)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Refunded != 0 || tally.Abandoned != 2 || len(prov.refundedIn) != 1 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
	if len(log.warns) != 1 || !strings.Contains(log.warns[0], "provider refund not recorded, row no longer refunding") ||
		!strings.Contains(log.warns[0], lost.ID.String()) || !strings.Contains(log.warns[0], "re_1") {
		t.Fatalf("warnings %v", log.warns)
	}
}

func TestRefundJobFailsAVNPayRefundWithoutPaidAtInsteadOfGuessingTheDate(t *testing.T) {
	prov := &refundProvider{ref: "re_1"}
	_, repo, uc := refundFixture(t, prov)
	p := claimed(0)
	p.Method = domain.MethodVNPay
	expectClaim(repo, p)
	expectHeartbeat(repo, p, true)
	repo.EXPECT().ApplyRefundFailure(gomock.Any(), gomock.Any(), p.ID, gomock.Any(), gomock.Any()).DoAndReturn(
		func(_ context.Context, _ any, _ uuid.UUID, d domain.RefundDecision, _ time.Time) (bool, error) {
			if d.Status != domain.RefundFailed {
				t.Fatalf("decision %+v", d)
			}
			return true, nil
		})

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Failed != 1 || len(prov.refundedIn) != 0 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
}

func TestRefundJobStopsWithoutCallingTheProviderWhenTheClaimFailsAndStillUnlocks(t *testing.T) {
	prov := &refundProvider{}
	db, repo, locker, uc := refundFixtureWithLocker(t, prov, &fakeLocker{})
	boom := &domain.RepositoryError{Err: errors.New("down")}
	repo.EXPECT().RequeueStaleRefunds(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), 3).Return(int64(0), boom)

	if _, err := uc.Execute(context.Background()); !errors.Is(err, boom) || db.Committed() || len(prov.refundedIn) != 0 || locker.unlocked != 1 {
		t.Fatalf("err %v calls %v unlocked %d", err, db.Calls(), locker.unlocked)
	}
}
