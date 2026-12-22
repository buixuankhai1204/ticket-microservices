package usecase

import (
	"context"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

const (
	refundLockKey       int64 = 550010
	refundCallTimeout         = 60 * time.Second
	refundRecordTimeout       = 15 * time.Second
)

type RefundSettings struct {
	BatchSize   int
	MaxAttempts int
	StaleAfter  time.Duration
}

type RefundTally struct {
	Requeued  int64
	Claimed   int
	Refunded  int
	Retrying  int
	Failed    int
	Abandoned int
}

type RunRefundsUseCase struct {
	db        port.Transactor
	repo      port.Repository
	locker    port.Locker
	providers domain.ProviderRegistry
	settings  RefundSettings
	log       logger.Logger
}

func NewRunRefundsUseCase(db port.Transactor, repo port.Repository, locker port.Locker, providers domain.ProviderRegistry, settings RefundSettings, log logger.Logger) *RunRefundsUseCase {
	return &RunRefundsUseCase{db: db, repo: repo, locker: locker, providers: providers, settings: settings, log: log}
}

func (uc *RunRefundsUseCase) Execute(ctx context.Context) (RefundTally, error) {
	var tally RefundTally
	unlock, acquired, err := uc.locker.TryLock(ctx, refundLockKey)
	if err != nil || !acquired {
		return tally, err
	}
	defer unlock()

	claimed, requeued, err := uc.claim(ctx, time.Now().UTC())
	tally.Requeued = requeued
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
		if err := uc.refundOne(ctx, p, &tally); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return tally, firstErr
}

func (uc *RunRefundsUseCase) claim(ctx context.Context, now time.Time) ([]domain.Payment, int64, error) {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	requeued, err := uc.repo.RequeueStaleRefunds(ctx, tx, now.Add(-uc.settings.StaleAfter), now, uc.settings.MaxAttempts)
	if err != nil {
		return nil, 0, err
	}
	claimed, err := uc.repo.ClaimDueRefunds(ctx, tx, now, uc.settings.BatchSize)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return claimed, requeued, nil
}

func (uc *RunRefundsUseCase) heartbeat(ctx context.Context, p domain.Payment) (bool, error) {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	still, err := uc.repo.HeartbeatRefund(ctx, tx, p.ID, time.Now().UTC())
	if err != nil {
		return false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	return still, nil
}

func (uc *RunRefundsUseCase) refundOne(ctx context.Context, p domain.Payment, tally *RefundTally) error {
	if still, err := uc.heartbeat(ctx, p); err != nil || !still {
		tally.Abandoned++
		return err
	}

	callCtx, cancelCall := context.WithTimeout(context.WithoutCancel(ctx), refundCallTimeout)
	ref, callErr := uc.callProvider(callCtx, p)
	cancelCall()

	record, cancelRecord := context.WithTimeout(context.WithoutCancel(ctx), refundRecordTimeout)
	defer cancelRecord()
	now := time.Now().UTC()
	decision := domain.RefundDecision{}
	if callErr != nil {
		decision = domain.DecideRefundFailure(p.RefundAttempts, callErr, uc.settings.MaxAttempts, now)
	}

	tx, err := uc.db.Begin(record)
	if err != nil {
		return &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(record)

	var recorded bool
	if callErr == nil {
		recorded, err = uc.repo.MarkRefunded(record, tx, p.ID, ref, now)
	} else {
		recorded, err = uc.repo.ApplyRefundFailure(record, tx, p.ID, decision, now)
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(record); err != nil {
		return &domain.RepositoryError{Err: err}
	}

	switch {
	case !recorded:
		tally.Abandoned++
		if callErr == nil {
			uc.log.Warn("provider refund not recorded, row no longer refunding", "payment_id", p.ID.String(), "refund_ref", ref)
		}
	case callErr == nil:
		tally.Refunded++
	case decision.Status == domain.RefundFailed:
		tally.Failed++
	default:
		tally.Retrying++
	}
	return nil
}

func (uc *RunRefundsUseCase) callProvider(ctx context.Context, p domain.Payment) (string, error) {
	if p.Method == domain.MethodVNPay && p.PaidAt == nil {
		return "", &domain.ProviderError{Reason: "paid_at is unknown, VNPay needs the transaction date"}
	}
	prov, err := uc.providers.For(p.Method)
	if err != nil {
		return "", &domain.ProviderError{Reason: "no provider for method " + string(p.Method)}
	}
	return prov.Refund(ctx, p.RefundRequest())
}
