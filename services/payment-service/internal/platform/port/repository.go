package port

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

type Repository interface {
	MarkEventProcessed(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) (alreadyProcessed bool, err error)

	LockBooking(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) error

	InsertPayment(ctx context.Context, tx pgx.Tx, p domain.Payment) (inserted bool, err error)

	HasAttempts(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) (bool, error)

	CancelOpenAttempts(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, now time.Time) (cancelled int64, err error)

	MarkSucceededForRefund(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, now time.Time) (marked int64, err error)
}
