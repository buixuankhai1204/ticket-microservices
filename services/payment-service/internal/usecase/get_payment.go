package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type GetPaymentUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewGetPaymentUseCase(db port.Transactor, repo port.Repository) *GetPaymentUseCase {
	return &GetPaymentUseCase{db: db, repo: repo}
}

func (uc *GetPaymentUseCase) Execute(ctx context.Context, userID, paymentID uuid.UUID) (domain.Payment, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return domain.Payment{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	p, err := uc.repo.GetPayment(ctx, tx, paymentID)
	if err != nil {
		return domain.Payment{}, err
	}
	if p.UserID != userID {
		return domain.Payment{}, domain.ErrNotFound
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.Payment{}, &domain.RepositoryError{Err: err}
	}
	return p, nil
}
