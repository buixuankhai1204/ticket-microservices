package usecase

import (
	"context"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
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
	providers domain.ProviderRegistry
	settings  RefundSettings
}

func NewRunRefundsUseCase(db port.Transactor, repo port.Repository, providers domain.ProviderRegistry, settings RefundSettings) *RunRefundsUseCase {
	return &RunRefundsUseCase{db: db, repo: repo, providers: providers, settings: settings}
}

func (uc *RunRefundsUseCase) Execute(ctx context.Context) (RefundTally, error) {
	var tally RefundTally
	now := time.Now().UTC()

	claimed, requeued, err := uc.claim(ctx, now)
	tally.Requeued = requeued
	if err != nil {
		return tally, err
	}
	tally.Claimed = len(claimed)

	var firstErr error
	for _, p := range claimed {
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

	acquired, err := uc.repo.TryRefundLock(ctx, tx)
	if err != nil {
		return nil, 0, err
	}
	if !acquired {
		return nil, 0, tx.Commit(ctx)
	}
	requeued, err := uc.repo.RequeueStaleRefunds(ctx, tx, now.Add(-uc.settings.StaleAfter), now)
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

func (uc *RunRefundsUseCase) refundOne(ctx context.Context, p domain.Payment, tally *RefundTally) error {
	ref, callErr := uc.callProvider(ctx, p)
	if callErr != nil && ctx.Err() != nil {
		tally.Abandoned++
		return nil
	}

	record := context.WithoutCancel(ctx)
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

	if callErr == nil {
		_, err = uc.repo.MarkRefunded(record, tx, p.ID, ref, now)
	} else {
		_, err = uc.repo.ApplyRefundFailure(record, tx, p.ID, decision, now)
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(record); err != nil {
		return &domain.RepositoryError{Err: err}
	}

	switch {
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
	prov, err := uc.providers.For(p.Method)
	if err != nil {
		return "", &domain.ProviderError{Reason: "no provider for method " + string(p.Method)}
	}
	return prov.Refund(ctx, p.RefundRequest())
}
