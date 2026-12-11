package usecase_test

import (
	"context"
	"errors"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

func TestStaleHoldsAreReportedOnAReadOnlyTransactionAndNothingIsWritten(t *testing.T) {
	stale := []domain.SeatReservation{
		{BookingID: uuid.New(), Status: domain.ReservationHeld},
		{BookingID: uuid.New(), Status: domain.ReservationHeld},
	}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().ListStaleHeldReservations(gomock.Any(), inTx(db), 1800).Return(stale, 205, nil)

	oldest, total, err := usecase.NewReportStaleHoldsUseCase(db, repo, 1800).Execute(context.Background())

	if err != nil || total != 205 || !slices.Equal(oldest, []uuid.UUID{stale[0].BookingID, stale[1].BookingID}) {
		t.Fatalf("got (%v, %d, %v), want both booking ids and the full count", oldest, total, err)
	}
	if !db.ReadOnly() || lastCall(db) != "commit" {
		t.Fatalf("calls %v, read only %v, want one committed read-only transaction", db.Calls(), db.ReadOnly())
	}
}

func TestCreatingAnEventStoresItWithItsSeatsAndTheAdminsCreatedEntryInOneTransaction(t *testing.T) {
	start := time.Date(2030, 6, 1, 19, 0, 0, 0, time.UTC)
	adminID := uuid.New()
	in := usecase.CreateNewEventInput{
		Name: "Gala", Venue: "Hall", StartsAt: start, EndsAt: start.Add(time.Hour), Status: domain.EventDraft,
		Layout:  domain.LayoutSpec{Sections: []domain.SectionSpec{{Name: "A", Rows: 2, SeatsPerRow: 3, PriceMinor: 100}}},
		ActorID: adminID,
	}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	var stored domain.Event
	gomock.InOrder(
		repo.EXPECT().
			CreateEventWithSeats(gomock.Any(), inTx(db), gomock.Any(), gomock.Cond(func(seats []domain.Seat) bool { return len(seats) == 6 })).
			DoAndReturn(func(_ context.Context, _ pgx.Tx, e domain.Event, _ []domain.Seat) error {
				stored = e
				return nil
			}),
		repo.EXPECT().
			InsertEventChange(gomock.Any(), inTx(db), gomock.Cond(func(c domain.EventChange) bool {
				return c.EventID == stored.ID && c.ActorID == adminID && c.Action == domain.EventChangeCreated &&
					c.FromStatus == nil && c.ToStatus != nil && *c.ToStatus == domain.EventDraft
			})).
			Return(nil),
	)

	event, seats, err := usecase.NewCreateNewEventUseCase(db, repo).Execute(context.Background(), in)

	if err != nil || len(seats) != 6 || event.Status != domain.EventDraft || stored.Status != domain.EventDraft || lastCall(db) != "commit" {
		t.Fatalf("got (%+v, %d seats, %v) with calls %v", event, len(seats), err, db.Calls())
	}
}

func TestAnInvalidEventNeverOpensATransaction(t *testing.T) {
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}

	_, _, err := usecase.NewCreateNewEventUseCase(db, repo).Execute(context.Background(), usecase.CreateNewEventInput{Name: ""})

	if !errors.Is(err, domain.ErrInvalidEvent) || db.Begun() {
		t.Fatalf("got err %v, begun %v, want ErrInvalidEvent without pinning a connection", err, db.Begun())
	}
}

func TestStoringAnEventRollsBackWhenTheRepositoryFails(t *testing.T) {
	start := time.Date(2030, 6, 1, 19, 0, 0, 0, time.UTC)
	boom := &domain.RepositoryError{Err: errors.New("bulk insert failed")}
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().CreateEventWithSeats(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(boom)

	_, _, err := usecase.NewCreateNewEventUseCase(db, repo).Execute(context.Background(), usecase.CreateNewEventInput{
		Name: "Gala", Venue: "Hall", StartsAt: start, EndsAt: start.Add(time.Hour),
		Layout: domain.LayoutSpec{Sections: []domain.SectionSpec{{Name: "A", Rows: 1, SeatsPerRow: 1}}},
	})

	if err != error(boom) || db.Committed() {
		t.Fatalf("got err %v with calls %v, want the repository error and no commit", err, db.Calls())
	}
}

func TestReadsRunInAReadOnlyTransactionAndPassThroughWhatTheRepositoryReturns(t *testing.T) {
	eventID := uuid.New()
	p := domain.Pagination{Limit: 20}

	t.Run("get event", func(t *testing.T) {
		repo := NewMockRepository(gomock.NewController(t))
		db := &FakeDB{}
		repo.EXPECT().GetEvent(gomock.Any(), inTx(db), eventID).Return(domain.Event{ID: eventID, Name: "Gala", Status: domain.EventCancelled}, nil)

		event, err := usecase.NewGetEventUseCase(db, repo).Execute(context.Background(), eventID)

		if err != nil || event.Name != "Gala" || !db.ReadOnly() {
			t.Fatalf("got (%+v, %v), read-only %v", event, err, db.ReadOnly())
		}
	})
	t.Run("list events asks only for on sale and paused ones", func(t *testing.T) {
		repo := NewMockRepository(gomock.NewController(t))
		db := &FakeDB{}
		want := domain.EventFilter{UpcomingOnly: true, Statuses: []domain.EventStatus{domain.EventOnSale, domain.EventPaused}}
		repo.EXPECT().ListEvents(gomock.Any(), inTx(db), want, p).Return([]domain.Event{{ID: eventID}}, 41, nil)

		events, total, err := usecase.NewListEventsUseCase(db, repo).Execute(context.Background(), domain.EventFilter{UpcomingOnly: true}, p)

		if err != nil || len(events) != 1 || total != 41 || !db.ReadOnly() {
			t.Fatalf("got (%d events, total %d, %v), read-only %v", len(events), total, err, db.ReadOnly())
		}
	})
}

func TestADraftIsNotFoundByAnyPublicReadAndItsSeatsAreNeverQueried(t *testing.T) {
	eventID := uuid.New()
	p := domain.Pagination{Limit: 20}
	reads := map[string]func(db *FakeDB, repo *MockRepository) error{
		"get event": func(db *FakeDB, repo *MockRepository) error {
			_, err := usecase.NewGetEventUseCase(db, repo).Execute(context.Background(), eventID)
			return err
		},
		"list seats": func(db *FakeDB, repo *MockRepository) error {
			_, _, err := usecase.NewListEventSeatsUseCase(db, repo).Execute(context.Background(), eventID, domain.SeatFilter{}, p)
			return err
		},
		"list sections": func(db *FakeDB, repo *MockRepository) error {
			_, _, err := usecase.NewListEventSectionsUseCase(db, repo).Execute(context.Background(), eventID, p)
			return err
		},
	}
	for name, read := range reads {
		for _, found := range []struct {
			event domain.Event
			err   error
		}{
			{domain.Event{ID: eventID, Status: domain.EventDraft}, nil},
			{domain.Event{}, domain.ErrNotFound},
		} {
			t.Run(name, func(t *testing.T) {
				repo := NewMockRepository(gomock.NewController(t))
				db := &FakeDB{}
				repo.EXPECT().GetEvent(gomock.Any(), inTx(db), eventID).Return(found.event, found.err)

				err := read(db, repo)

				if !errors.Is(err, domain.ErrNotFound) || !db.ReadOnly() || db.Committed() {
					t.Fatalf("got err %v with calls %v, want ErrNotFound from a read-only transaction that rolled back", err, db.Calls())
				}
			})
		}
	}
}
