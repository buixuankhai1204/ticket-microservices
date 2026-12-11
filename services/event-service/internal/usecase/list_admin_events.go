package usecase

import (
	"context"

	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ListAdminEventsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewListAdminEventsUseCase(db port.Transactor, repo port.Repository) *ListAdminEventsUseCase {
	return &ListAdminEventsUseCase{db: db, repo: repo}
}

func (uc *ListAdminEventsUseCase) Execute(ctx context.Context, f domain.EventFilter, p domain.Pagination) ([]domain.AdminEvent, int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	events, total, err := uc.repo.ListAdminEvents(ctx, tx, f, p)
	if err != nil {
		return nil, 0, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return events, total, nil
}
