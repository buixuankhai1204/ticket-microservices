package port

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
)

type Repository interface {
	ListEvents(ctx context.Context, tx pgx.Tx, f domain.EventFilter, p domain.Pagination) (events []domain.Event, total int, err error)

	GetEvent(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error)

	CreateEventWithSeats(ctx context.Context, tx pgx.Tx, e domain.Event, seats []domain.Seat) error

	InsertEventChange(ctx context.Context, tx pgx.Tx, change domain.EventChange) error

	ListSeatsForEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, f domain.SeatFilter, p domain.Pagination) (seats []domain.Seat, total int, err error)

	ListSectionsForEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, p domain.Pagination) (sections []domain.SectionSummary, total int, err error)

	LockSeatsForReservation(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, seatIDs []uuid.UUID) (seats []domain.Seat, err error)

	UpdateSeatsStatus(ctx context.Context, tx pgx.Tx, seatIDs []uuid.UUID, status string) error

	CreateSeatReservation(ctx context.Context, tx pgx.Tx, reservation domain.SeatReservation) (created bool, err error)

	LockSeatReservation(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) (domain.SeatReservation, error)

	ListStaleHeldReservations(ctx context.Context, tx pgx.Tx, olderThanSecs int) (oldest []domain.SeatReservation, total int, err error)

	UpdateSeatReservationStatus(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, status string) error

	WriteOutbox(ctx context.Context, tx pgx.Tx, ev domain.OutboxEvent) error

	MarkEventProcessed(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) (alreadyProcessed bool, err error)

	ListAdminEvents(ctx context.Context, tx pgx.Tx, f domain.EventFilter, p domain.Pagination) (events []domain.AdminEvent, total int, err error)

	SummarizeEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) (groups []domain.SeatGroup, err error)

	ListEventChanges(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, p domain.Pagination) (changes []domain.EventChange, total int, err error)

	GetEventForKeyShare(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error)

	LockEvent(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error)

	UpdateEvent(ctx context.Context, tx pgx.Tx, e domain.Event) error
}
