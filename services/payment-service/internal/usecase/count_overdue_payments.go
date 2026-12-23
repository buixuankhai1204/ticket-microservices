package usecase

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type CountOverduePaymentsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewCountOverduePaymentsUseCase(db port.Transactor, repo port.Repository) *CountOverduePaymentsUseCase {
	return &CountOverduePaymentsUseCase{db: db, repo: repo}
}

func (uc *CountOverduePaymentsUseCase) Execute(ctx context.Context) (domain.OverduePayments, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return domain.OverduePayments{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)
	overdue, err := uc.repo.OverduePayments(ctx, tx, time.Now().UTC())
	if err != nil {
		return domain.OverduePayments{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.OverduePayments{}, &domain.RepositoryError{Err: err}
	}
	return overdue, nil
}
