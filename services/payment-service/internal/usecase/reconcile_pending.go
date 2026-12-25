package usecase

import (
	"context"
	"errors"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

const (
	reconcileLockKey       int64 = 550011
	reconcileCallTimeout         = 60 * time.Second
	reconcileRecordTimeout       = 15 * time.Second
)

type QueriedSettler interface {
	SettleQueried(ctx context.Context, p domain.Payment, status domain.ProviderStatus) (HandleProviderEventResult, error)
}

type ReconcileSettings struct {
	BatchSize int
	Lease     time.Duration
}

type ReconcileTally struct {
	Claimed   int
	Settled   int
	Expired   int
	Closed    int
	Retrying  int
	GivenUp   int
	Abandoned int
}

type ReconcilePendingUseCase struct {
	db        port.Transactor
	repo      port.Repository
	locker    port.Locker
	providers domain.ProviderRegistry
	settler   QueriedSettler
	settings  ReconcileSettings
	log       logger.Logger
}

func NewReconcilePendingUseCase(db port.Transactor, repo port.Repository, locker port.Locker, providers domain.ProviderRegistry, settler QueriedSettler, settings ReconcileSettings, log logger.Logger) *ReconcilePendingUseCase {
	return &ReconcilePendingUseCase{db: db, repo: repo, locker: locker, providers: providers, settler: settler, settings: settings, log: log}
}

func (uc *ReconcilePendingUseCase) Execute(ctx context.Context) (ReconcileTally, error) {
	var tally ReconcileTally
	unlock, acquired, err := uc.locker.TryLock(ctx, reconcileLockKey)
	if err != nil || !acquired {
		return tally, err
	}
	defer unlock()

	claimed, err := uc.claim(ctx, time.Now().UTC())
	if err != nil {
		return tally, err
	}
	tally.Claimed = len(claimed)

	var firstErr error
	for i, p := range claimed {
		if ctx.Err() != nil {
			tally.Abandoned += len(claimed) - i
			break
		}
		if err := uc.reconcileOne(ctx, p, &tally); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return tally, firstErr
}

func (uc *ReconcilePendingUseCase) claim(ctx context.Context, now time.Time) ([]domain.Payment, error) {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return nil, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	claimed, err := uc.repo.ClaimOverduePayments(ctx, tx, now, now.Add(uc.settings.Lease), domain.MaxReconcileAttempts, uc.settings.BatchSize)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, &domain.RepositoryError{Err: err}
	}
	return claimed, nil
}

func (uc *ReconcilePendingUseCase) reconcileOne(ctx context.Context, p domain.Payment, tally *ReconcileTally) error {
	detached := context.WithoutCancel(ctx)
	callCtx, cancelCall := context.WithTimeout(detached, reconcileCallTimeout)
	plan, status, cause := uc.askProvider(callCtx, p)
	cancelCall()

	record, cancelRecord := context.WithTimeout(detached, reconcileRecordTimeout)
	defer cancelRecord()

	switch plan.Action {
	case domain.ReconcileSettle:
		if _, err := uc.settler.SettleQueried(record, p, status); err != nil {
			return errors.Join(err, uc.retry(record, p, "settlement failed: "+err.Error(), tally))
		}
		tally.Settled++
		return nil
	case domain.ReconcileExpire:
		return uc.expire(record, p, plan, tally)
	case domain.ReconcileClose:
		return uc.close(record, p, tally)
	}
	return uc.retry(record, p, cause, tally)
}

func (uc *ReconcilePendingUseCase) askProvider(ctx context.Context, p domain.Payment) (domain.ReconcilePlan, domain.ProviderStatus, string) {
	none := domain.ProviderStatus{}
	if p.ProviderRef == "" {
		return domain.ReconcilePlan{Action: domain.ReconcileExpire, Reason: domain.FailureNoProviderSession}, none, ""
	}
	prov, err := uc.providers.For(p.Method)
	if err != nil {
		return domain.ReconcilePlan{Action: domain.ReconcileRetry}, none, err.Error()
	}
	status, err := prov.QueryStatus(ctx, domain.StatusQuery{PaymentID: p.ID, ProviderRef: p.ProviderRef, CreatedAt: p.ProviderQueryDate()})
	if err != nil {
		return domain.ReconcilePlan{Action: domain.ReconcileRetry}, none, err.Error()
	}
	plan := domain.PlanReconcile(p.Status, status.Outcome)
	if plan.Action != domain.ReconcileCloseSession {
		return plan, status, "provider answered " + string(status.Outcome)
	}
	err = prov.ExpireSession(ctx, p.ProviderRef)
	if errors.Is(err, domain.ErrNotSupported) {
		return domain.ReconcilePlan{Action: domain.ReconcileExpire, Reason: plan.Reason, AwaitsAnswer: true}, status, ""
	}
	if err != nil {
		return domain.ReconcilePlan{Action: domain.ReconcileRetry}, status, "payment still pending: " + err.Error()
	}
	return domain.ReconcilePlan{Action: domain.ReconcileExpire, Reason: plan.Reason}, status, ""
}

func (uc *ReconcilePendingUseCase) expire(ctx context.Context, p domain.Payment, plan domain.ReconcilePlan, tally *ReconcileTally) error {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	if err := uc.repo.LockBooking(ctx, tx, p.BookingID); err != nil {
		return err
	}
	now := time.Now().UTC()
	expired, err := uc.repo.ExpirePendingAttempt(ctx, tx, p.ID, plan.Reason, now)
	if err != nil {
		return err
	}
	if expired {
		if plan.AwaitsAnswer {
			_, err = uc.repo.RecordReconcileAttempt(ctx, tx, p.ID, now.Add(domain.ReconcileBackoff(p.ReconcileAttempts+1)))
		} else {
			_, err = uc.repo.RecordFinalAnswer(ctx, tx, p.ID, now)
		}
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return &domain.RepositoryError{Err: err}
	}
	if expired {
		tally.Expired++
	} else {
		tally.Abandoned++
	}
	return nil
}

func (uc *ReconcilePendingUseCase) close(ctx context.Context, p domain.Payment, tally *ReconcileTally) error {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	closed, err := uc.repo.RecordFinalAnswer(ctx, tx, p.ID, time.Now().UTC())
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return &domain.RepositoryError{Err: err}
	}
	if closed {
		tally.Closed++
	} else {
		tally.Abandoned++
	}
	return nil
}

func (uc *ReconcilePendingUseCase) retry(ctx context.Context, p domain.Payment, cause string, tally *ReconcileTally) error {
	attempts := p.ReconcileAttempts + 1
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	recorded, err := uc.repo.RecordReconcileAttempt(ctx, tx, p.ID, time.Now().UTC().Add(domain.ReconcileBackoff(attempts)))
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return &domain.RepositoryError{Err: err}
	}
	switch {
	case !recorded:
		tally.Abandoned++
	case attempts >= domain.MaxReconcileAttempts:
		tally.GivenUp++
		uc.log.Error("reconciliation gave up, left for an operator", "payment_id", p.ID.String(), "booking_id", p.BookingID.String(), "status", string(p.Status), "attempts", attempts, "cause", cause)
	default:
		tally.Retrying++
		uc.log.Warn("payment not reconciled, will retry", "payment_id", p.ID.String(), "attempts", attempts, "cause", cause)
	}
	return nil
}
