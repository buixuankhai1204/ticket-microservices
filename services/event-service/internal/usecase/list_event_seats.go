package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ListEventSeatsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewListEventSeatsUseCase(db port.Transactor, repo port.Repository) *ListEventSeatsUseCase {
	return &ListEventSeatsUseCase{db: db, repo: repo}
}

func (uc *ListEventSeatsUseCase) Execute(ctx context.Context, eventID uuid.UUID, f domain.SeatFilter, p domain.Pagination) ([]domain.Seat, int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	seats, total, err := uc.repo.ListSeatsForEvent(ctx, tx, eventID, f, p)
	if err != nil {
		return nil, 0, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return seats, total, nil
}
