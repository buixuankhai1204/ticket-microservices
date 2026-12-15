package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"go.uber.org/mock/gomock"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/usecase"
)

type reservation struct {
	request domain.BookingRequested
	seatIDs []uuid.UUID
}

func newReservation(seats int) reservation {
	r := reservation{request: domain.BookingRequested{
		ID: uuid.New(), BookingID: uuid.New(), UserID: uuid.New(), TicketedEventID: uuid.New(),
	}}
	for range seats {
		r.seatIDs = append(r.seatIDs, uuid.New())
	}
	r.request.SeatIDs = r.seatIDs
	return r
}

func (r reservation) seats(statuses ...string) []domain.Seat {
	out := make([]domain.Seat, len(statuses))
	for i, status := range statuses {
		out[i] = domain.Seat{ID: r.seatIDs[i], EventID: r.request.TicketedEventID, Status: status}
	}
	return out
}

func upcomingEvent() domain.Event {
	return domain.Event{Status: domain.EventOnSale, EndsAt: time.Now().Add(time.Hour)}
}

func expectUpcomingEvent(repo *MockRepository) {
	repo.EXPECT().GetEventForKeyShare(gomock.Any(), gomock.Any(), gomock.Any()).Return(upcomingEvent(), nil)
}

func failureWith(reason string, bookingID uuid.UUID) gomock.Matcher {
	return gomock.Cond(func(ev domain.OutboxEvent) bool {
		failed, ok := ev.(domain.SeatReservationFailedEvent)
		return ok && failed.Reason == reason && failed.BookingID == bookingID
	})
}

func reservedTotalling(totalPriceMinor int64, bookingID uuid.UUID) gomock.Matcher {
	return gomock.Cond(func(ev domain.OutboxEvent) bool {
		reserved, ok := ev.(domain.SeatReservedEvent)
		return ok && reserved.TotalPriceMinor == totalPriceMinor && reserved.BookingID == bookingID
	})
}

func TestFreeSeatsAreHeldAndTheOutcomeIsPublishedInTheSameTransaction(t *testing.T) {
	r := newReservation(2)
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	ctx := gomock.Any()
	seats := r.seats(domain.SeatAvailable, domain.SeatAvailable)
	seats[0].PriceMinor, seats[1].PriceMinor = 5000, 12550
	gomock.InOrder(
		repo.EXPECT().MarkEventProcessed(ctx, inTx(db), r.request.ID).Return(false, nil),
		repo.EXPECT().GetEventForKeyShare(ctx, inTx(db), r.request.TicketedEventID).Return(upcomingEvent(), nil),
		repo.EXPECT().LockSeatsForReservation(ctx, inTx(db), r.request.TicketedEventID, r.seatIDs).
			Return(seats, nil),
		repo.EXPECT().CreateSeatReservation(ctx, inTx(db), domain.SeatReservation{
			BookingID: r.request.BookingID, EventID: r.request.TicketedEventID, SeatIDs: r.seatIDs, Status: domain.ReservationHeld,
		}).Return(true, nil),
		repo.EXPECT().UpdateSeatsStatus(ctx, inTx(db), r.seatIDs, domain.SeatReserved).Return(nil),
		repo.EXPECT().WriteOutbox(ctx, inTx(db), reservedTotalling(17550, r.request.BookingID)).Return(nil),
	)

	already, err := usecase.NewReserveSeatUseCase(db, repo).Execute(context.Background(), r.request)

	if err != nil || already {
		t.Fatalf("got (%v, %v), want (false, nil)", already, err)
	}
	if lastCall(db) != "commit" {
		t.Fatalf("calls = %v, want the commit to come last", db.Calls())
	}
}

func TestAReservationThatCannotBeHonouredIsAnsweredWithAFailureAndLeavesEverySeatAlone(t *testing.T) {
	tests := []struct {
		name       string
		lock       func(r reservation) ([]domain.Seat, error)
		wantReason string
	}{
		{"one of the seats is already reserved", func(r reservation) ([]domain.Seat, error) {
			return r.seats(domain.SeatAvailable, domain.SeatReserved), nil
		}, domain.ReasonSeatUnavailable},
		{"one of the seats is already booked", func(r reservation) ([]domain.Seat, error) {
			return r.seats(domain.SeatBooked, domain.SeatAvailable), nil
		}, domain.ReasonSeatUnavailable},
		{"one of the seats does not belong to the event", func(r reservation) ([]domain.Seat, error) {
			return r.seats(domain.SeatAvailable), nil
		}, domain.ReasonSeatNotFound},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newReservation(2)
			repo := NewMockRepository(gomock.NewController(t))
			db := &FakeDB{}
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), r.request.ID).Return(false, nil)
			expectUpcomingEvent(repo)
			seats, lockErr := tc.lock(r)
			repo.EXPECT().LockSeatsForReservation(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(seats, lockErr)
			repo.EXPECT().UpdateSeatsStatus(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Times(0)
			repo.EXPECT().CreateSeatReservation(gomock.Any(), gomock.Any(), gomock.Any()).Times(0)
			repo.EXPECT().WriteOutbox(gomock.Any(), inTx(db), failureWith(tc.wantReason, r.request.BookingID)).Return(nil)

			already, err := usecase.NewReserveSeatUseCase(db, repo).Execute(context.Background(), r.request)

			if err != nil || already {
				t.Fatalf("got (%v, %v): a refused reservation is a normal outcome, not an error", already, err)
			}
			if lastCall(db) != "commit" {
				t.Fatalf("calls = %v, the failure event must be committed", db.Calls())
			}
		})
	}
}

func TestSeatsAreNeverReadForAnEventThatIsMissingOverOrNotOnSale(t *testing.T) {
	tests := []struct {
		name       string
		event      domain.Event
		err        error
		wantReason string
	}{
		{"the event does not exist", domain.Event{}, domain.ErrNotFound, domain.ReasonEventNotFound},
		{"the event has ended", domain.Event{Status: domain.EventOnSale, EndsAt: time.Now().Add(-time.Minute)}, nil, domain.ReasonEventEnded},
		{"the event is a draft", domain.Event{Status: domain.EventDraft, EndsAt: time.Now().Add(time.Hour)}, nil, domain.ReasonEventNotFound},
		{"sales are paused", domain.Event{Status: domain.EventPaused, EndsAt: time.Now().Add(time.Hour)}, nil, domain.ReasonSalesPaused},
		{"the event is cancelled", domain.Event{Status: domain.EventCancelled, EndsAt: time.Now().Add(time.Hour)}, nil, domain.ReasonEventCancelled},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			r := newReservation(1)
			repo := NewMockRepository(gomock.NewController(t))
			db := &FakeDB{}
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), r.request.ID).Return(false, nil)
			repo.EXPECT().GetEventForKeyShare(gomock.Any(), inTx(db), r.request.TicketedEventID).Return(tc.event, tc.err)
			repo.EXPECT().WriteOutbox(gomock.Any(), inTx(db), failureWith(tc.wantReason, r.request.BookingID)).Return(nil)

			_, err := usecase.NewReserveSeatUseCase(db, repo).Execute(context.Background(), r.request)

			if err != nil || lastCall(db) != "commit" {
				t.Fatalf("err = %v, calls = %v, want the refusal committed", err, db.Calls())
			}
		})
	}
}

func TestAnEventAlreadyProcessedIsAcknowledgedWithoutTouchingSeatsOrPublishing(t *testing.T) {
	r := newReservation(1)
	repo := NewMockRepository(gomock.NewController(t))
	db := &FakeDB{}
	repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), r.request.ID).Return(true, nil)

	already, err := usecase.NewReserveSeatUseCase(db, repo).Execute(context.Background(), r.request)

	if err != nil || !already {
		t.Fatalf("got (%v, %v), want (true, nil)", already, err)
	}
	if !db.Committed() {
		t.Fatalf("calls = %v, want the processed marker committed", db.Calls())
	}
}

func TestAnyFailureWhileHoldingSeatsRollsBackAndPublishesNothing(t *testing.T) {
	boom := &domain.RepositoryError{Err: errors.New("serialization failure")}
	steps := map[string]func(r reservation, repo *MockRepository){
		"marking the event processed": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, boom)
		},
		"reading the event": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
			repo.EXPECT().GetEventForKeyShare(gomock.Any(), gomock.Any(), gomock.Any()).Return(domain.Event{}, boom)
		},
		"locking the seats": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
			expectUpcomingEvent(repo)
			repo.EXPECT().LockSeatsForReservation(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(nil, boom)
		},
		"recording the reservation": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
			expectUpcomingEvent(repo)
			repo.EXPECT().LockSeatsForReservation(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).
				Return(r.seats(domain.SeatAvailable), nil)
			repo.EXPECT().CreateSeatReservation(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, boom)
		},
		"updating the seats": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
			expectUpcomingEvent(repo)
			repo.EXPECT().LockSeatsForReservation(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).
				Return(r.seats(domain.SeatAvailable), nil)
			repo.EXPECT().CreateSeatReservation(gomock.Any(), gomock.Any(), gomock.Any()).Return(true, nil)
			repo.EXPECT().UpdateSeatsStatus(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(boom)
		},
		"writing the outbox": func(r reservation, repo *MockRepository) {
			repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
			expectUpcomingEvent(repo)
			repo.EXPECT().LockSeatsForReservation(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).
				Return(r.seats(domain.SeatAvailable), nil)
			repo.EXPECT().CreateSeatReservation(gomock.Any(), gomock.Any(), gomock.Any()).Return(true, nil)
			repo.EXPECT().UpdateSeatsStatus(gomock.Any(), gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)
			repo.EXPECT().WriteOutbox(gomock.Any(), gomock.Any(), gomock.Any()).Return(boom)
		},
	}
	for name, arrange := range steps {
		t.Run(name, func(t *testing.T) {
			r := newReservation(1)
			repo := NewMockRepository(gomock.NewController(t))
			db := &FakeDB{}
			arrange(r, repo)

			_, err := usecase.NewReserveSeatUseCase(db, repo).Execute(context.Background(), r.request)

			if err != error(boom) {
				t.Fatalf("err = %v, want the repository error untouched so the consumer can classify it", err)
			}
			if db.Committed() {
				t.Fatalf("calls = %v: a half-applied reservation must never be committed", db.Calls())
			}
		})
	}
}

func TestReservingFailsWithARepositoryErrorWhenNoTransactionCanBeOpenedOrCommitted(t *testing.T) {
	r := newReservation(1)

	t.Run("begin", func(t *testing.T) {
		repo := NewMockRepository(gomock.NewController(t))
		_, err := usecase.NewReserveSeatUseCase(&FakeDB{BeginErr: errors.New("pool exhausted")}, repo).
			Execute(context.Background(), r.request)

		var repoErr *domain.RepositoryError
		if !errors.As(err, &repoErr) {
			t.Fatalf("err = %v, want a RepositoryError", err)
		}
	})
	t.Run("commit", func(t *testing.T) {
		repo := NewMockRepository(gomock.NewController(t))
		repo.EXPECT().MarkEventProcessed(gomock.Any(), gomock.Any(), gomock.Any()).Return(false, nil)
		repo.EXPECT().GetEventForKeyShare(gomock.Any(), gomock.Any(), gomock.Any()).Return(domain.Event{}, domain.ErrNotFound)
		repo.EXPECT().WriteOutbox(gomock.Any(), gomock.Any(), gomock.Any()).Return(nil)

		_, err := usecase.NewReserveSeatUseCase(&FakeDB{CommitErr: errors.New("connection reset")}, repo).
			Execute(context.Background(), r.request)

		var repoErr *domain.RepositoryError
		if !errors.As(err, &repoErr) {
			t.Fatalf("err = %v, want a RepositoryError", err)
		}
	})
}
