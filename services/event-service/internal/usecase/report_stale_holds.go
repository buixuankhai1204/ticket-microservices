package usecase

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ReportStaleHoldsUseCase struct {
	db              port.Transactor
	repo            port.Repository
	holdTimeoutSecs int
}

func NewReportStaleHoldsUseCase(db port.Transactor, repo port.Repository, holdTimeoutSecs int) *ReportStaleHoldsUseCase {
	return &ReportStaleHoldsUseCase{db: db, repo: repo, holdTimeoutSecs: holdTimeoutSecs}
}

func (uc *ReportStaleHoldsUseCase) Execute(ctx context.Context) (oldest []uuid.UUID, total int, err error) {
	tx, err := uc.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	stale, total, err := uc.repo.ListStaleHeldReservations(ctx, tx, uc.holdTimeoutSecs)
	if err != nil {
		return nil, 0, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, 0, &domain.RepositoryError{Err: err}
	}

	oldest = make([]uuid.UUID, len(stale))
	for i, reservation := range stale {
		oldest[i] = reservation.BookingID
	}
	return oldest, total, nil
}
