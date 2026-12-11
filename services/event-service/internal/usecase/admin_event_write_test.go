package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

func TestPublishingAnEventThatEndsWhileWaitingForItsLockIsRefused(t *testing.T) {
	eventID := uuid.New()
	endsAt := time.Now().UTC().Add(150 * time.Millisecond)
	event := domain.Event{ID: eventID, Status: domain.EventDraft, StartsAt: endsAt.Add(-time.Hour), EndsAt: endsAt}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().LockEvent(gomock.Any(), inTx(db), eventID).DoAndReturn(func(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
		time.Sleep(time.Until(endsAt.Add(20 * time.Millisecond)))
		return event, nil
	})
	repo.EXPECT().UpdateEvent(gomock.Any(), gomock.Any(), gomock.Any()).Times(0)
	repo.EXPECT().InsertEventChange(gomock.Any(), gomock.Any(), gomock.Any()).Times(0)

	_, err := usecase.NewChangeEventStatusUseCase(db, repo).Execute(context.Background(), usecase.ChangeEventStatusInput{
		EventID: eventID,
		Action:  domain.EventChangePublished,
	})

	if !errors.Is(err, domain.ErrInvalidTransition) || db.Committed() {
		t.Fatalf("got error %v and calls %v, want an invalid transition and rollback", err, db.Calls())
	}
}

func TestEditingAnEventThatEndsWhileWaitingForItsLockIsRefused(t *testing.T) {
	eventID := uuid.New()
	endsAt := time.Now().UTC().Add(150 * time.Millisecond)
	event := domain.Event{ID: eventID, Status: domain.EventOnSale, StartsAt: endsAt.Add(-time.Hour), EndsAt: endsAt}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().LockEvent(gomock.Any(), inTx(db), eventID).DoAndReturn(func(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
		time.Sleep(time.Until(endsAt.Add(20 * time.Millisecond)))
		return event, nil
	})
	repo.EXPECT().UpdateEvent(gomock.Any(), gomock.Any(), gomock.Any()).Times(0)
	repo.EXPECT().InsertEventChange(gomock.Any(), gomock.Any(), gomock.Any()).Times(0)

	_, err := usecase.NewUpdateEventDetailsUseCase(db, repo).Execute(context.Background(), usecase.UpdateEventDetailsInput{
		EventID:     eventID,
		Name:        "Updated",
		Description: "Updated details",
		Venue:       "New venue",
		StartsAt:    endsAt.Add(time.Hour),
		EndsAt:      endsAt.Add(2 * time.Hour),
	})

	if !errors.Is(err, domain.ErrEventNotEditable) || db.Committed() {
		t.Fatalf("got error %v and calls %v, want ErrEventNotEditable and rollback", err, db.Calls())
	}
}

func TestChangingStatusRecordsTheTimeAfterTheEventLockIsAcquired(t *testing.T) {
	eventID := uuid.New()
	lockReturnedAt := time.Now().UTC()
	event := domain.Event{
		ID: eventID, Status: domain.EventDraft, StartsAt: lockReturnedAt.Add(-time.Hour), EndsAt: lockReturnedAt.Add(time.Hour),
	}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().LockEvent(gomock.Any(), inTx(db), eventID).DoAndReturn(func(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
		lockReturnedAt = time.Now().UTC()
		time.Sleep(5 * time.Millisecond)
		return event, nil
	})
	repo.EXPECT().UpdateEvent(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(_ context.Context, _ pgx.Tx, updated domain.Event) error {
		if updated.StatusChangedAt == nil || !updated.StatusChangedAt.After(lockReturnedAt) {
			t.Errorf("status_changed_at = %v, want a time after the event lock", updated.StatusChangedAt)
		}
		return nil
	})
	repo.EXPECT().InsertEventChange(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(_ context.Context, _ pgx.Tx, change domain.EventChange) error {
		if !change.OccurredAt.After(lockReturnedAt) {
			t.Errorf("occurred_at = %v, want a time after the event lock", change.OccurredAt)
		}
		return nil
	})

	if _, err := usecase.NewChangeEventStatusUseCase(db, repo).Execute(context.Background(), usecase.ChangeEventStatusInput{
		EventID: eventID,
		Action:  domain.EventChangePublished,
	}); err != nil {
		t.Fatal(err)
	}
}

func TestEditingAnEventRecordsTheHistoryTimeAfterItsLockIsAcquired(t *testing.T) {
	eventID := uuid.New()
	lockReturnedAt := time.Now().UTC()
	event := domain.Event{
		ID: eventID, Status: domain.EventOnSale, Name: "Gala", Venue: "Hall",
		StartsAt: lockReturnedAt.Add(time.Hour), EndsAt: lockReturnedAt.Add(2 * time.Hour),
	}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().LockEvent(gomock.Any(), inTx(db), eventID).DoAndReturn(func(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
		lockReturnedAt = time.Now().UTC()
		time.Sleep(5 * time.Millisecond)
		return event, nil
	})
	repo.EXPECT().UpdateEvent(gomock.Any(), inTx(db), gomock.Any()).Return(nil)
	repo.EXPECT().InsertEventChange(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(_ context.Context, _ pgx.Tx, change domain.EventChange) error {
		if !change.OccurredAt.After(lockReturnedAt) {
			t.Errorf("occurred_at = %v, want a time after the event lock", change.OccurredAt)
		}
		return nil
	})

	_, err := usecase.NewUpdateEventDetailsUseCase(db, repo).Execute(context.Background(), usecase.UpdateEventDetailsInput{
		EventID: eventID, Name: "Updated", Venue: "New venue",
		StartsAt: lockReturnedAt.Add(time.Hour), EndsAt: lockReturnedAt.Add(2 * time.Hour),
	})
	if err != nil {
		t.Fatal(err)
	}
}
