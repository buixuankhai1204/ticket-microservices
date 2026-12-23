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

type queryProvider struct {
	fakeProvider
	outcome       domain.ProviderOutcome
	queryErr      error
	queried       []domain.StatusQuery
	inTx          []bool
	transactionNo string
}

func (p *queryProvider) QueryStatus(_ context.Context, q domain.StatusQuery) (domain.ProviderStatus, error) {
	p.queried = append(p.queried, q)
	calls := p.db.Calls()
	p.inTx = append(p.inTx, calls[len(calls)-1] != "commit")
	return domain.ProviderStatus{Outcome: p.outcome, TransactionNo: p.transactionNo}, p.queryErr
}

type fakeSettler struct{ settled []domain.ProviderStatus }

func (s *fakeSettler) SettleQueried(_ context.Context, _ domain.Payment, status domain.ProviderStatus) (usecase.HandleProviderEventResult, error) {
	s.settled = append(s.settled, status)
	return usecase.HandleProviderEventResult{}, nil
}

func overdue(ref string, attempts int) domain.Payment {
	return domain.Payment{
		ID: uuid.New(), BookingID: uuid.New(), Method: domain.MethodCard, ProviderRef: ref,
		Status: domain.StatusPending, ReconcileAttempts: attempts, UpdatedAt: time.Now(),
	}
}

func reconcileFixture(t *testing.T, prov *queryProvider, locker *fakeLocker) (*FakeDB, *MockRepository, *fakeSettler, *usecase.ReconcilePendingUseCase) {
	t.Helper()
	db := &FakeDB{}
	prov.db = db
	repo := NewMockRepository(gomock.NewController(t))
	settler := &fakeSettler{}
	uc := usecase.NewReconcilePendingUseCase(db, repo, locker, fakeRegistry{prov}, settler,
		usecase.ReconcileSettings{BatchSize: 10, Lease: time.Minute}, &recordingLog{})
	return db, repo, settler, uc
}

func expectOverdueClaim(repo *MockRepository, rows ...domain.Payment) {
	repo.EXPECT().ClaimOverduePayments(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any(), domain.MaxReconcileAttempts, 10).Return(rows, nil)
}

func TestReconcileActsOnWhatTheProviderSaysAndQueriesItOutsideATransaction(t *testing.T) {
	unreachable := &domain.ProviderError{Transient: true, Reason: "unreachable"}
	tests := []struct {
		name        string
		ref         string
		outcome     domain.ProviderOutcome
		queryErr    error
		expireErr   error
		wantQueries int
		wantExpired []string
		wantExpire  string
		wantSettled int
		wantRetry   bool
	}{
		{name: "paid settles", ref: "cs_1", outcome: domain.OutcomePaid, wantQueries: 1, wantSettled: 1},
		{name: "failed expires", ref: "cs_1", outcome: domain.OutcomeFailed, wantQueries: 1, wantExpire: domain.FailureProviderFailed},
		{name: "expired expires", ref: "cs_1", outcome: domain.OutcomeExpired, wantQueries: 1, wantExpire: domain.FailureProviderExpired},
		{name: "no transaction expires", ref: "cs_1", outcome: domain.OutcomeNoTransaction, wantQueries: 1, wantExpire: domain.FailureNoTransaction},
		{name: "no provider session expires without a query", wantExpire: domain.FailureNoProviderSession},
		{name: "an open session is expired first", ref: "cs_1", outcome: domain.OutcomePending, wantQueries: 1, wantExpired: []string{"cs_1"}, wantExpire: domain.FailureProviderExpired},
		{name: "a provider with no cancel call is expired all the same", ref: "cs_1", outcome: domain.OutcomePending, expireErr: domain.ErrNotSupported, wantQueries: 1, wantExpired: []string{"cs_1"}, wantExpire: domain.FailureProviderExpired},
		{name: "a session that just completed backs off", ref: "cs_1", outcome: domain.OutcomePending, expireErr: domain.ErrSessionCompleted, wantQueries: 1, wantExpired: []string{"cs_1"}, wantRetry: true},
		{name: "an unreachable provider backs off", ref: "cs_1", queryErr: unreachable, wantQueries: 1, wantRetry: true},
		{name: "a rejected query never expires the attempt", ref: "cs_1", queryErr: &domain.ProviderError{Reason: "rejected"}, wantQueries: 1, wantRetry: true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			prov := &queryProvider{outcome: tc.outcome, queryErr: tc.queryErr, transactionNo: "14000001"}
			prov.expireErr = tc.expireErr
			db, repo, settler, uc := reconcileFixture(t, prov, &fakeLocker{})
			p := overdue(tc.ref, 2)
			expectOverdueClaim(repo, p)
			if tc.wantExpire != "" {
				repo.EXPECT().LockBooking(gomock.Any(), gomock.Any(), p.BookingID).Return(nil)
				repo.EXPECT().ExpirePendingAttempt(gomock.Any(), gomock.Any(), p.ID, tc.wantExpire, gomock.Any()).Return(true, nil)
			}
			if tc.wantRetry {
				before := time.Now()
				repo.EXPECT().RecordReconcileAttempt(gomock.Any(), gomock.Any(), p.ID, gomock.Cond(func(x any) bool {
					wait := x.(time.Time).Sub(before)
					return wait >= domain.ReconcileBackoff(3) && wait < domain.ReconcileBackoff(3)+time.Minute
				})).Return(true, nil)
			}

			tally, err := uc.Execute(context.Background())
			if err != nil {
				t.Fatal(err)
			}
			for _, got := range settler.settled {
				if got.TransactionNo != "14000001" {
					t.Fatalf("the provider's transaction number was not passed to the settlement: %+v", got)
				}
			}
			if len(prov.queried) != tc.wantQueries || len(settler.settled) != tc.wantSettled || len(prov.expired) != len(tc.wantExpired) {
				t.Fatalf("queries=%d settled=%d session expiries=%v, tally %+v", len(prov.queried), len(settler.settled), prov.expired, tally)
			}
			for _, inTx := range prov.inTx {
				if inTx {
					t.Fatalf("provider queried inside a transaction: %v", db.Calls())
				}
			}
		})
	}
}

func TestReconcileDoesNothingWhenAnotherInstanceHoldsTheLock(t *testing.T) {
	db, _, _, uc := reconcileFixture(t, &queryProvider{}, &fakeLocker{refuse: true})
	if _, err := uc.Execute(context.Background()); err != nil || db.Begun() {
		t.Fatalf("err=%v begun=%v", err, db.Begun())
	}
}

func TestReconcileStopsSchedulingAnAttemptAfterTheLastTry(t *testing.T) {
	prov := &queryProvider{queryErr: errors.New("down")}
	_, repo, _, uc := reconcileFixture(t, prov, &fakeLocker{})
	p := overdue("cs_1", domain.MaxReconcileAttempts-1)
	expectOverdueClaim(repo, p)
	repo.EXPECT().RecordReconcileAttempt(gomock.Any(), gomock.Any(), p.ID, gomock.Any()).Return(true, nil)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.GivenUp != 1 || tally.Retrying != 0 {
		t.Fatalf("tally %+v err %v", tally, err)
	}
}

func TestReconcileSendsNoQueryDateForAnAttemptWithoutOneRatherThanItsOwnTimestamps(t *testing.T) {
	prov := &queryProvider{queryErr: &domain.ProviderError{Reason: "no create date"}}
	_, repo, _, uc := reconcileFixture(t, prov, &fakeLocker{})
	p := overdue("ref", 0)
	p.Method, p.CreatedAt, p.ProviderCreatedAt = domain.MethodVNPay, time.Now(), nil
	expectOverdueClaim(repo, p)
	repo.EXPECT().RecordReconcileAttempt(gomock.Any(), gomock.Any(), p.ID, gomock.Any()).Return(true, nil)

	tally, err := uc.Execute(context.Background())
	if err != nil || tally.Retrying != 1 || tally.Expired != 0 || len(prov.queried) != 1 || !prov.queried[0].CreatedAt.IsZero() {
		t.Fatalf("tally %+v queries %+v err %v", tally, prov.queried, err)
	}
}
