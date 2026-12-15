package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type GetEventSummaryUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewGetEventSummaryUseCase(db port.Transactor, repo port.Repository) *GetEventSummaryUseCase {
	return &GetEventSummaryUseCase{db: db, repo: repo}
}

func (uc *GetEventSummaryUseCase) Execute(ctx context.Context, eventID uuid.UUID) (domain.EventSummary, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return domain.EventSummary{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	groups, err := uc.repo.SummarizeEvent(ctx, tx, eventID)
	if err != nil {
		return domain.EventSummary{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.EventSummary{}, &domain.RepositoryError{Err: err}
	}
	return domain.NewEventSummary(groups), nil
}
