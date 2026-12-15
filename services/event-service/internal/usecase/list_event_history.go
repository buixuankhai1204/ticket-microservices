package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ListEventHistoryUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewListEventHistoryUseCase(db port.Transactor, repo port.Repository) *ListEventHistoryUseCase {
	return &ListEventHistoryUseCase{db: db, repo: repo}
}

func (uc *ListEventHistoryUseCase) Execute(ctx context.Context, eventID uuid.UUID, p domain.Pagination) ([]domain.EventChange, int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	changes, total, err := uc.repo.ListEventChanges(ctx, tx, eventID, p)
	if err != nil {
		return nil, 0, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return changes, total, nil
}
