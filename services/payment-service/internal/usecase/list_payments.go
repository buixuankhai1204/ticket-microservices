package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type ListPaymentsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewListPaymentsUseCase(db port.Transactor, repo port.Repository) *ListPaymentsUseCase {
	return &ListPaymentsUseCase{db: db, repo: repo}
}

func (uc *ListPaymentsUseCase) Execute(ctx context.Context, userID uuid.UUID, bookingID *uuid.UUID, page domain.Pagination) ([]domain.Payment, int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	payments, total, err := uc.repo.ListPayments(ctx, tx, userID, bookingID, page)
	if err != nil {
		return nil, 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return payments, total, nil
}
