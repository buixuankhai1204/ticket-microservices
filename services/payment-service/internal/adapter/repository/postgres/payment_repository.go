package postgres

import (
	"context"
	"encoding/json"
	"errors"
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
		                       failure_reason, hold_expires_at, refund_status, created_at, updated_at,
		                       method, session_expires_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULLIF($9, ''), $10, $11, $12, $13, NULLIF($14, ''), $15)
		 ON CONFLICT (booking_id, attempt) DO NOTHING`,
		p.ID, p.BookingID, p.UserID, p.TicketedEventID, p.AmountMinor, p.Currency, string(p.Status), p.Attempt,
		p.FailureReason, p.HoldExpiresAt, string(p.RefundStatus), p.CreatedAt, p.UpdatedAt,
		string(p.Method), p.SessionExpiresAt,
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
		 SET status = CASE WHEN status = 'expired' THEN status ELSE 'cancelled' END, failure_reason = $2, updated_at = $3
		 WHERE booking_id = $1 AND status IN ('payable', 'pending', 'failed', 'expired')`,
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

const paymentColumns = `id, booking_id, user_id, ticketed_event_id, amount_minor, currency, COALESCE(method, ''), status, attempt,
	COALESCE(provider_ref, ''), COALESCE(failure_reason, ''), hold_expires_at, session_expires_at, refund_status,
	refund_attempts, COALESCE(refund_ref, ''), COALESCE(refund_failure_reason, ''), paid_at, created_at, updated_at, reconcile_attempts, provider_created_at, COALESCE(provider_transaction_no, '')`

func scanPayment(row pgx.Row) (domain.Payment, error) {
	var p domain.Payment
	var method, status, refund string
	err := row.Scan(&p.ID, &p.BookingID, &p.UserID, &p.TicketedEventID, &p.AmountMinor, &p.Currency, &method, &status,
		&p.Attempt, &p.ProviderRef, &p.FailureReason, &p.HoldExpiresAt, &p.SessionExpiresAt, &refund,
		&p.RefundAttempts, &p.RefundRef, &p.RefundFailure, &p.PaidAt, &p.CreatedAt, &p.UpdatedAt,
		&p.ReconcileAttempts, &p.ProviderCreatedAt, &p.ProviderTransactionNo)
	p.Method = domain.Method(method)
	p.Status = domain.PaymentStatus(status)
	p.RefundStatus = domain.RefundStatus(refund)
	return p, err
}

func (r *Repository) ListAttemptsForBooking(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) ([]domain.Payment, error) {
	rows, err := tx.Query(ctx, `SELECT `+paymentColumns+` FROM payments WHERE booking_id = $1 ORDER BY attempt DESC`, bookingID)
	if err != nil {
		return nil, repoErr("list attempts", err)
	}
	defer rows.Close()
	var out []domain.Payment
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			return nil, repoErr("scan attempt", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, repoErr("list attempts", err)
	}
	return out, nil
}

func (r *Repository) StartAttempt(ctx context.Context, tx pgx.Tx, p domain.Payment) error {
	tag, err := tx.Exec(ctx,
		`UPDATE payments
		 SET status = 'pending', method = $2, session_expires_at = $3, updated_at = $4
		 WHERE id = $1 AND status = 'payable'`,
		p.ID, string(p.Method), p.SessionExpiresAt, p.UpdatedAt,
	)
	if err != nil {
		return repoErr("start attempt", err)
	}
	if tag.RowsAffected() != 1 {
		return domain.ErrNotFound
	}
	return nil
}

func (r *Repository) CancelAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (string, error) {
	var ref string
	err := tx.QueryRow(ctx,
		`UPDATE payments SET status = 'cancelled', failure_reason = $2, updated_at = $3
		 WHERE id = $1 AND status = 'pending'
		 RETURNING COALESCE(provider_ref, '')`,
		id, reason, now,
	).Scan(&ref)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", repoErr("cancel attempt", err)
	}
	return ref, nil
}

func (r *Repository) SetProviderRef(ctx context.Context, tx pgx.Tx, id uuid.UUID, providerRef string, providerCreatedAt, now time.Time) (bool, error) {
	var created *time.Time
	if !providerCreatedAt.IsZero() {
		created = &providerCreatedAt
	}
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET provider_ref = $2, provider_created_at = $3, updated_at = $4 WHERE id = $1 AND status = 'pending'`,
		id, providerRef, created, now,
	)
	if err != nil {
		return false, repoErr("set provider ref", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) MarkAttemptFailed(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = $3
		 WHERE id = $1 AND status = 'pending' AND provider_ref IS NULL`,
		id, reason, now,
	)
	if err != nil {
		return false, repoErr("mark attempt failed", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) GetPayment(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Payment, error) {
	p, err := scanPayment(tx.QueryRow(ctx, `SELECT `+paymentColumns+` FROM payments WHERE id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Payment{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Payment{}, repoErr("get payment", err)
	}
	return p, nil
}

func (r *Repository) ListPayments(ctx context.Context, tx pgx.Tx, userID uuid.UUID, bookingID *uuid.UUID, page domain.Pagination) ([]domain.Payment, int, error) {
	var total int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM payments WHERE user_id = $1 AND ($2::uuid IS NULL OR booking_id = $2)`,
		userID, bookingID,
	).Scan(&total); err != nil {
		return nil, 0, repoErr("count payments", err)
	}
	rows, err := tx.Query(ctx,
		`SELECT `+paymentColumns+` FROM payments
		 WHERE user_id = $1 AND ($2::uuid IS NULL OR booking_id = $2)
		 ORDER BY created_at DESC, id DESC LIMIT $3 OFFSET $4`,
		userID, bookingID, page.Limit, page.Offset,
	)
	if err != nil {
		return nil, 0, repoErr("list payments", err)
	}
	defer rows.Close()
	out := []domain.Payment{}
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			return nil, 0, repoErr("scan payment", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, repoErr("list payments", err)
	}
	return out, total, nil
}

func (r *Repository) SettleAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, forRefund bool, transactionNo string, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments
		 SET status = 'succeeded', updated_at = $3, paid_at = $3,
		     provider_transaction_no = NULLIF($4, ''),
		     failure_reason = CASE WHEN $2 THEN failure_reason ELSE NULL END,
		     refund_status = CASE WHEN $2 THEN 'pending' ELSE 'none' END,
		     next_refund_at = CASE WHEN $2 THEN $3::timestamptz ELSE NULL END
		 WHERE id = $1 AND status IN ('payable', 'pending', 'failed', 'cancelled', 'expired')`,
		id, forRefund, now, transactionNo,
	)
	if err != nil {
		return false, repoErr("settle attempt", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) FailPendingAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET status = 'failed', failure_reason = $2, updated_at = $3
		 WHERE id = $1 AND status = 'pending'`,
		id, reason, now,
	)
	if err != nil {
		return false, repoErr("fail pending attempt", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) WriteOutbox(ctx context.Context, tx pgx.Tx, ev domain.OutboxEvent) error {
	payload, err := json.Marshal(ev)
	if err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("marshal outbox payload: %w", err)}
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO outbox_events (id, aggregate_id, aggregate_type, event_type, payload) VALUES ($1, $2, $3, $4, $5)`,
		ev.EventID(), ev.AggregateID(), ev.AggregateType(), ev.EventType(), payload,
	); err != nil {
		return repoErr("insert outbox event", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM outbox_events WHERE id = $1`, ev.EventID()); err != nil {
		return repoErr("delete outbox event", err)
	}
	return nil
}

func (r *Repository) RequeueStaleRefunds(ctx context.Context, tx pgx.Tx, staleBefore time.Time, now time.Time, maxAttempts int) (int64, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments
		 SET refund_attempts = refund_attempts + 1,
		     refund_status = CASE WHEN refund_attempts + 1 >= $3 THEN 'failed' ELSE 'pending' END,
		     refund_failure_reason = CASE WHEN refund_attempts + 1 >= $3 THEN 'attempts exhausted: the refund call never finished' ELSE refund_failure_reason END,
		     next_refund_at = CASE WHEN refund_attempts + 1 >= $3 THEN NULL ELSE $2::timestamptz END,
		     updated_at = $2
		 WHERE refund_status = 'refunding' AND updated_at < $1`,
		staleBefore, now, maxAttempts,
	)
	if err != nil {
		return 0, repoErr("requeue stale refunds", err)
	}
	return tag.RowsAffected(), nil
}

func (r *Repository) HeartbeatRefund(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx, `UPDATE payments SET updated_at = $2 WHERE id = $1 AND refund_status = 'refunding'`, id, now)
	if err != nil {
		return false, repoErr("heartbeat refund", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) ClaimDueRefunds(ctx context.Context, tx pgx.Tx, now time.Time, limit int) ([]domain.Payment, error) {
	rows, err := tx.Query(ctx,
		`UPDATE payments SET refund_status = 'refunding', updated_at = $1
		 WHERE id IN (
		     SELECT id FROM payments
		     WHERE refund_status = 'pending' AND next_refund_at <= $1
		     ORDER BY next_refund_at, id
		     LIMIT $2
		     FOR UPDATE SKIP LOCKED
		 )
		 RETURNING `+paymentColumns,
		now, limit,
	)
	if err != nil {
		return nil, repoErr("claim due refunds", err)
	}
	defer rows.Close()
	out := []domain.Payment{}
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			return nil, repoErr("scan claimed refund", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, repoErr("claim due refunds", err)
	}
	return out, nil
}

func (r *Repository) MarkRefunded(ctx context.Context, tx pgx.Tx, id uuid.UUID, refundRef string, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET refund_status = 'refunded', refund_ref = $2, next_refund_at = NULL, updated_at = $3
		 WHERE id = $1 AND refund_status = 'refunding'`,
		id, refundRef, now,
	)
	if err != nil {
		return false, repoErr("mark refunded", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) ApplyRefundFailure(ctx context.Context, tx pgx.Tx, id uuid.UUID, d domain.RefundDecision, now time.Time) (bool, error) {
	var next *time.Time
	if d.Status == domain.RefundPending {
		next = &d.NextAt
	}
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET refund_status = $2, refund_attempts = $3, next_refund_at = $4, refund_failure_reason = $5, updated_at = $6
		 WHERE id = $1 AND refund_status = 'refunding'`,
		id, string(d.Status), d.Attempts, next, d.Reason, now,
	)
	if err != nil {
		return false, repoErr("apply refund failure", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) CountFailedRefunds(ctx context.Context, tx pgx.Tx) (int, error) {
	var n int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM payments WHERE refund_status = 'failed'`).Scan(&n); err != nil {
		return 0, repoErr("count failed refunds", err)
	}
	return n, nil
}

func (r *Repository) ClaimOverduePayments(ctx context.Context, tx pgx.Tx, now, leaseUntil time.Time, maxAttempts, limit int) ([]domain.Payment, error) {
	rows, err := tx.Query(ctx,
		`UPDATE payments SET next_check_at = $2
		 WHERE id IN (
		     SELECT id FROM payments
		     WHERE (status = 'pending'
		            OR (status IN ('cancelled', 'expired') AND provider_ref IS NOT NULL AND provider_answered_at IS NULL))
		       AND session_expires_at <= $1
		       AND (next_check_at IS NULL OR next_check_at <= $1)
		       AND reconcile_attempts < $3
		     ORDER BY COALESCE(next_check_at, session_expires_at), id
		     LIMIT $4
		     FOR UPDATE SKIP LOCKED
		 )
		 RETURNING `+paymentColumns,
		now, leaseUntil, maxAttempts, limit,
	)
	if err != nil {
		return nil, repoErr("claim overdue payments", err)
	}
	defer rows.Close()
	out := []domain.Payment{}
	for rows.Next() {
		p, err := scanPayment(rows)
		if err != nil {
			return nil, repoErr("scan overdue payment", err)
		}
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return nil, repoErr("claim overdue payments", err)
	}
	return out, nil
}

func (r *Repository) ExpirePendingAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, reason string, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET status = 'expired', failure_reason = $2, next_check_at = NULL, updated_at = $3
		 WHERE id = $1 AND status = 'pending'`,
		id, reason, now,
	)
	if err != nil {
		return false, repoErr("expire pending attempt", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) RecordReconcileAttempt(ctx context.Context, tx pgx.Tx, id uuid.UUID, nextCheckAt time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET reconcile_attempts = reconcile_attempts + 1, next_check_at = $2
		 WHERE id = $1 AND status IN ('pending', 'cancelled', 'expired') AND provider_answered_at IS NULL`,
		id, nextCheckAt,
	)
	if err != nil {
		return false, repoErr("record reconcile attempt", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) RecordFinalAnswer(ctx context.Context, tx pgx.Tx, id uuid.UUID, now time.Time) (bool, error) {
	tag, err := tx.Exec(ctx,
		`UPDATE payments SET provider_answered_at = $2, next_check_at = NULL
		 WHERE id = $1 AND status IN ('cancelled', 'expired') AND provider_answered_at IS NULL`,
		id, now,
	)
	if err != nil {
		return false, repoErr("record final provider answer", err)
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) OverduePayments(ctx context.Context, tx pgx.Tx, now time.Time) (domain.OverduePayments, error) {
	var o domain.OverduePayments
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*), MIN(created_at) FROM payments WHERE status = 'pending' AND session_expires_at < $1`, now,
	).Scan(&o.Count, &o.OldestCreatedAt); err != nil {
		return domain.OverduePayments{}, repoErr("count overdue payments", err)
	}
	return o, nil
}
