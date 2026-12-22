package usecase

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type CountFailedRefundsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewCountFailedRefundsUseCase(db port.Transactor, repo port.Repository) *CountFailedRefundsUseCase {
	return &CountFailedRefundsUseCase{db: db, repo: repo}
}

func (uc *CountFailedRefundsUseCase) Execute(ctx context.Context) (int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	n, err := uc.repo.CountFailedRefunds(ctx, tx)
	if err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, &domain.RepositoryError{Err: err}
	}
	return n, nil
}
