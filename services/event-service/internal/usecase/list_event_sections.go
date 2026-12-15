package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ListEventSectionsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewListEventSectionsUseCase(db port.Transactor, repo port.Repository) *ListEventSectionsUseCase {
	return &ListEventSectionsUseCase{db: db, repo: repo}
}

func (uc *ListEventSectionsUseCase) Execute(ctx context.Context, eventID uuid.UUID, p domain.Pagination) ([]domain.SectionSummary, int, error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	if _, err := publiclyVisibleEvent(ctx, uc.repo, tx, eventID); err != nil {
		return nil, 0, err
	}

	sections, total, err := uc.repo.ListSectionsForEvent(ctx, tx, eventID, p)
	if err != nil {
		return nil, 0, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	return sections, total, nil
}
