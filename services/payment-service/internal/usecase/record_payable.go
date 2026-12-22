package usecase

import (
	"context"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type RecordPayableUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewRecordPayableUseCase(db port.Transactor, repo port.Repository) *RecordPayableUseCase {
	return &RecordPayableUseCase{db: db, repo: repo}
}

func (uc *RecordPayableUseCase) Execute(ctx context.Context, ev domain.BookingPaymentRequested) (bool, error) {
	payable, err := domain.NewPayable(ev, time.Now().UTC())
	if err != nil {
		return false, err
	}

	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	already, err := uc.repo.MarkEventProcessed(ctx, tx, ev.EventID)
	if err != nil {
		return false, err
	}
	if already {
		if err := tx.Commit(ctx); err != nil {
			return true, &domain.RepositoryError{Err: err}
		}
		return true, nil
	}

	if err := uc.repo.LockBooking(ctx, tx, ev.BookingID); err != nil {
		return false, err
	}
	if _, err := uc.repo.InsertPayment(ctx, tx, *payable); err != nil {
		return false, err
	}

	if err := tx.Commit(ctx); err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	return false, nil
}
