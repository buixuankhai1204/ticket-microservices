package usecase

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type CancelEventInput struct {
	EventID uuid.UUID
	Reason  string
	ActorID uuid.UUID
}

type CancelEventUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewCancelEventUseCase(db port.Transactor, repo port.Repository) *CancelEventUseCase {
	return &CancelEventUseCase{db: db, repo: repo}
}

func (uc *CancelEventUseCase) Execute(ctx context.Context, in CancelEventInput) (domain.Event, error) {
	reason, err := domain.ValidateCancelReason(in.Reason)
	if err != nil {
		return domain.Event{}, err
	}

	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	event, err := uc.repo.LockEvent(ctx, tx, in.EventID)
	if err != nil {
		return domain.Event{}, err
	}
	now := time.Now().UTC()
	from := event.Status
	if err := event.Cancel(reason, now); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.UpdateEvent(ctx, tx, event); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.InsertEventChange(ctx, tx, domain.NewStatusChange(domain.EventChangeCancelled, event, in.ActorID, from, now)); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.WriteOutbox(ctx, tx, domain.NewEventCancelledEvent(event.ID, reason, now)); err != nil {
		return domain.Event{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: err}
	}
	return event, nil
}
