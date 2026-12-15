package usecase

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type UpdateEventDetailsInput struct {
	EventID     uuid.UUID
	Name        string
	Description string
	Venue       string
	StartsAt    time.Time
	EndsAt      time.Time
	ActorID     uuid.UUID
}

type UpdateEventDetailsUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewUpdateEventDetailsUseCase(db port.Transactor, repo port.Repository) *UpdateEventDetailsUseCase {
	return &UpdateEventDetailsUseCase{db: db, repo: repo}
}

func (uc *UpdateEventDetailsUseCase) Execute(ctx context.Context, in UpdateEventDetailsInput) (domain.Event, error) {
	validationNow := time.Now().UTC()
	if err := domain.ValidateEventDetails(in.Name, in.Description, in.Venue, in.StartsAt, in.EndsAt, validationNow); err != nil {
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
	oldStartsAt, oldEndsAt := event.StartsAt, event.EndsAt
	changed, rescheduled, err := event.UpdateDetails(in.Name, in.Description, in.Venue, in.StartsAt, in.EndsAt, now)
	if err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.UpdateEvent(ctx, tx, event); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.InsertEventChange(ctx, tx, domain.NewUpdatedChange(event, in.ActorID, changed, now)); err != nil {
		return domain.Event{}, err
	}
	if rescheduled {
		if err := uc.repo.WriteOutbox(ctx, tx, domain.NewEventRescheduledEvent(event, oldStartsAt, oldEndsAt, now)); err != nil {
			return domain.Event{}, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: err}
	}
	return event, nil
}
