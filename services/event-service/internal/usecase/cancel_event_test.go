package usecase_test

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

func TestACancellationIsCommittedOnlyTogetherWithItsAnnouncement(t *testing.T) {
	boom := &domain.RepositoryError{Err: errors.New("boom")}
	tests := []struct {
		name      string
		outboxErr error
		last      string
	}{
		{"the announcement is written", nil, "commit"},
		{"the announcement cannot be written", boom, "rollback"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			eventID := uuid.New()
			repo := NewMockRepository(gomock.NewController(t))
			db := &FakeDB{}
			note := func(call string) { db.Note(call) }
			repo.EXPECT().LockEvent(gomock.Any(), inTx(db), eventID).DoAndReturn(func(context.Context, pgx.Tx, uuid.UUID) (domain.Event, error) {
				note("lock")
				return domain.Event{ID: eventID, Status: domain.EventPaused, EndsAt: time.Now().Add(time.Hour)}, nil
			})
			repo.EXPECT().UpdateEvent(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(context.Context, pgx.Tx, domain.Event) error {
				note("update")
				return nil
			})
			repo.EXPECT().InsertEventChange(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(context.Context, pgx.Tx, domain.EventChange) error {
				note("history")
				return nil
			})
			repo.EXPECT().WriteOutbox(gomock.Any(), inTx(db), gomock.Any()).DoAndReturn(func(context.Context, pgx.Tx, domain.OutboxEvent) error {
				note("outbox")
				return tc.outboxErr
			})

			_, err := usecase.NewCancelEventUseCase(db, repo).Execute(context.Background(),
				usecase.CancelEventInput{EventID: eventID, Reason: "Flood"})

			want := []string{"begin", "lock", "update", "history", "outbox", tc.last}
			if !errors.Is(err, tc.outboxErr) || !slices.Equal(db.Calls(), want) {
				t.Fatalf("err = %v, calls = %v, want %v and %v", err, db.Calls(), tc.outboxErr, want)
			}
		})
	}
}

func TestAnUnusableCancelReasonNeverOpensATransaction(t *testing.T) {
	db := &FakeDB{}

	_, err := usecase.NewCancelEventUseCase(db, NewMockRepository(gomock.NewController(t))).Execute(context.Background(),
		usecase.CancelEventInput{EventID: uuid.New(), Reason: strings.Repeat("a", domain.MaxCancelReasonLength+1)})

	if !errors.Is(err, domain.ErrInvalidCancelReason) || db.Begun() {
		t.Fatalf("err = %v, calls = %v, want an invalid reason before any transaction", err, db.Calls())
	}
}
