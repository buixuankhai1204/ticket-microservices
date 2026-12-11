package usecase

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ChangeEventStatusInput struct {
	EventID uuid.UUID
	Action  domain.EventChangeAction
	ActorID uuid.UUID
}

type ChangeEventStatusUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewChangeEventStatusUseCase(db port.Transactor, repo port.Repository) *ChangeEventStatusUseCase {
	return &ChangeEventStatusUseCase{db: db, repo: repo}
}

func (uc *ChangeEventStatusUseCase) Execute(ctx context.Context, in ChangeEventStatusInput) (domain.Event, error) {
	now := time.Now().UTC()

	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	event, err := uc.repo.LockEvent(ctx, tx, in.EventID)
	if err != nil {
		return domain.Event{}, err
	}
	from := event.Status
	if err := applyStatusAction(&event, in.Action, now); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.UpdateEvent(ctx, tx, event); err != nil {
		return domain.Event{}, err
	}
	if err := uc.repo.InsertEventChange(ctx, tx, domain.NewStatusChange(in.Action, event, in.ActorID, from, now)); err != nil {
		return domain.Event{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: err}
	}
	return event, nil
}

func applyStatusAction(e *domain.Event, action domain.EventChangeAction, now time.Time) error {
	switch action {
	case domain.EventChangePublished:
		return e.Publish(now)
	case domain.EventChangePaused:
		return e.Pause(now)
	case domain.EventChangeResumed:
		return e.Resume(now)
	default:
		return domain.ErrInvalidTransition
	}
}
