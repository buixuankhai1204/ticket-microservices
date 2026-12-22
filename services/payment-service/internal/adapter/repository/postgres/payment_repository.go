package postgres

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

type Repository struct{}

func New() *Repository { return &Repository{} }

func repoErr(op string, err error) error {
	return &domain.RepositoryError{Err: fmt.Errorf("%s: %w", op, err)}
}

func (r *Repository) MarkEventProcessed(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) (bool, error) {
	tag, err := tx.Exec(ctx, `INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`, eventID)
	if err != nil {
		return false, repoErr("mark processed_events", err)
	}
	return tag.RowsAffected() == 0, nil
}

func (r *Repository) LockBooking(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) error {
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, bookingID.String()); err != nil {
		return repoErr("lock booking", err)
	}
	return nil
}

func (r *Repository) InsertPayment(ctx context.Context, tx pgx.Tx, p domain.Payment) (bool, error) {
	tag, err := tx.Exec(ctx,
		`INSERT INTO payments (id, booking_id, user_id, ticketed_event_id, amount_minor, currency, status, attempt,
		                       failure_reason, hold_expires_at, refund_status, created_at, updated_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10, $11, $12, $13)
		 ON CONFLICT (booking_id, attempt) DO NOTHING`,
		p.ID, p.BookingID, p.UserID, p.TicketedEventID, p.AmountMinor, p.Currency, string(p.Status), p.Attempt,
		p.FailureReason, p.HoldExpiresAt, string(p.RefundStatus), p.CreatedAt, p.UpdatedAt,
	)
	if err != nil {
		return false, repoErr("insert payment", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) HasAttempts(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) (bool, error) {
	var exists bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM payments WHERE booking_id = $1)`, bookingID,
	).Scan(&exists); err != nil {
		return false, repoErr("check attempts", err)
	}
	return exists, nil
}

func (r *Repository) CancelOpenAttempts(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, now time.Time) (int64, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments
		 SET status = 'cancelled', failure_reason = $2, updated_at = $3
		 WHERE booking_id = $1 AND status IN ('payable', 'pending', 'failed')`,
		bookingID, domain.FailureBookingCancelled, now,
	)
	if err != nil {
		return 0, repoErr("cancel attempts", err)
	}
	return tag.RowsAffected(), nil
}

func (r *Repository) MarkSucceededForRefund(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, now time.Time) (int64, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments
		 SET refund_status = 'pending', next_refund_at = $2, updated_at = $2
		 WHERE booking_id = $1 AND status = 'succeeded' AND refund_status = 'none'`,
		bookingID, now,
	)
	if err != nil {
		return 0, repoErr("mark refund", err)
	}
	return tag.RowsAffected(), nil
}
