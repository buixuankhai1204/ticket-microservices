package usecase

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type ReserveSeatUseCase struct {
	db   port.Transactor
	repo port.Repository
}

func NewReserveSeatUseCase(db port.Transactor, repo port.Repository) *ReserveSeatUseCase {
	return &ReserveSeatUseCase{db: db, repo: repo}
}

func (uc *ReserveSeatUseCase) Execute(ctx context.Context, ev domain.BookingRequested) (alreadyProcessed bool, err error) {
	tx, err := uc.db.Begin(ctx)
	if err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	defer tx.Rollback(ctx)

	already, err := uc.repo.MarkEventProcessed(ctx, tx, ev.ID)
	if err != nil {
		return false, err
	}
	if already {
		if err := tx.Commit(ctx); err != nil {
			return false, &domain.RepositoryError{Err: err}
		}
		return true, nil
	}

	outboxEvent, err := uc.reserveOrFail(ctx, tx, ev, time.Now().UTC())
	if err != nil {
		return false, err
	}

	if outboxEvent != nil {
		if err := uc.repo.WriteOutbox(ctx, tx, outboxEvent); err != nil {
			return false, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return false, &domain.RepositoryError{Err: err}
	}
	return false, nil
}

func (uc *ReserveSeatUseCase) reserveOrFail(ctx context.Context, tx pgx.Tx, ev domain.BookingRequested, now time.Time) (domain.OutboxEvent, error) {
	refuse := func(reason string) domain.OutboxEvent {
		return domain.NewSeatReservationFailedEvent(ev.BookingID, ev.TicketedEventID, ev.SeatIDs, reason, now)
	}

	event, err := uc.repo.GetEvent(ctx, tx, ev.TicketedEventID)
	if errors.Is(err, domain.ErrNotFound) {
		return refuse(domain.ReasonEventNotFound), nil
	}
	if err != nil {
		return nil, err
	}
	if event.HasEnded(now) {
		return refuse(domain.ReasonEventEnded), nil
	}

	seats, err := uc.repo.LockSeatsForReservation(ctx, tx, ev.TicketedEventID, ev.SeatIDs)
	if errors.Is(err, domain.ErrNotFound) {
		return refuse(domain.ReasonEventNotFound), nil
	}
	if err != nil {
		return nil, err
	}

	if len(seats) != len(ev.SeatIDs) {
		return refuse(domain.ReasonSeatNotFound), nil
	}

	for i := range seats {
		if rErr := seats[i].Reserve(); rErr != nil {
			return refuse(domain.ReasonSeatUnavailable), nil
		}
	}

	created, err := uc.repo.CreateSeatReservation(ctx, tx, domain.SeatReservation{
		BookingID: ev.BookingID,
		EventID:   ev.TicketedEventID,
		SeatIDs:   ev.SeatIDs,
		Status:    domain.ReservationHeld,
	})
	if err != nil {
		return nil, err
	}
	if !created {
		return nil, nil
	}
	if err := uc.repo.UpdateSeatsStatus(ctx, tx, ev.SeatIDs, domain.SeatReserved); err != nil {
		return nil, err
	}

	return domain.NewSeatReservedEvent(ev.BookingID, ev.TicketedEventID, ev.SeatIDs, now), nil
}
