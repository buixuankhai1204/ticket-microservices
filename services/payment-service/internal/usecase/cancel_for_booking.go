package usecase

import (
	"context"
	"time"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
)

type CancelForBookingUseCase struct {
	db       port.Transactor
	repo     port.Repository
	currency string
}

func NewCancelForBookingUseCase(db port.Transactor, repo port.Repository, currency string) *CancelForBookingUseCase {
	return &CancelForBookingUseCase{db: db, repo: repo, currency: currency}
}

func (uc *CancelForBookingUseCase) Execute(ctx context.Context, ev domain.BookingCancelled) (bool, error) {
	now := time.Now().UTC()
	tombstone, err := domain.NewTombstone(ev, uc.currency, now)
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
	has, err := uc.repo.HasAttempts(ctx, tx, ev.BookingID)
	if err != nil {
		return false, err
	}
	if !has {
		if _, err := uc.repo.InsertPayment(ctx, tx, *tombstone); err != nil {
			return false, err
		}
	} else {
		if _, err := uc.repo.CancelOpenAttempts(ctx, tx, ev.BookingID, now); err != nil {
			return false, err
		}
		if _, err := uc.repo.MarkSucceededForRefund(ctx, tx, ev.BookingID, now); err != nil {
			return false, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	return false, nil
}
