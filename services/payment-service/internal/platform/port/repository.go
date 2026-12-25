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

	ListAttemptsForBooking(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) ([]domain.Payment, error)

	StartAttempt(ctx context.Context, tx pgx.Tx, p domain.Payment) error

	CancelAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (providerRef string, err error)

	SetProviderRef(ctx context.Context, tx pgx.Tx, id uuid.UUID, providerRef string, providerCreatedAt, now time.Time) (updated bool, err error)

	MarkAttemptFailed(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (updated bool, err error)

	SettleAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, forRefund bool, transactionNo string, now time.Time) (updated bool, err error)

	FailPendingAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (updated bool, err error)

	WriteOutbox(ctx context.Context, tx pgx.Tx, ev domain.OutboxEvent) error

	RequeueStaleRefunds(ctx context.Context, tx pgx.Tx, staleBefore time.Time, now time.Time, maxAttempts int) (requeued int64, err error)

	HeartbeatRefund(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) (stillRefunding bool, err error)

	ClaimDueRefunds(ctx context.Context, tx pgx.Tx, now time.Time, limit int) ([]domain.Payment, error)

	MarkRefunded(ctx context.Context, tx pgx.Tx, id uuid.UUID, refundRef string, now time.Time) (updated bool, err error)

	ApplyRefundFailure(ctx context.Context, tx pgx.Tx, id uuid.UUID, d domain.RefundDecision, now time.Time) (updated bool, err error)

	CountFailedRefunds(ctx context.Context, tx pgx.Tx) (int, error)

	ClaimOverduePayments(ctx context.Context, tx pgx.Tx, now, leaseUntil time.Time, maxAttempts, limit int) ([]domain.Payment, error)

	ExpirePendingAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (updated bool, err error)

	RecordReconcileAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, nextCheckAt time.Time) (updated bool, err error)

	RecordFinalAnswer(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) (updated bool, err error)

	OverduePayments(ctx context.Context, tx pgx.Tx, now time.Time) (domain.OverduePayments, error)

	GetPayment(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Payment, error)

	ListPayments(ctx context.Context, tx pgx.Tx, userID uuid.UUID, bookingID *uuid.UUID, p domain.Pagination) ([]domain.Payment, int, error)
}
