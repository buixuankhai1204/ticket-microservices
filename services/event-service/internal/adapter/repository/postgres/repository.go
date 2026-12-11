package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/event-service/internal/platform/port"
)

type Repository struct{}

func New() *Repository {
	return &Repository{}
}

var _ port.Repository = (*Repository)(nil)

type rowScanner interface {
	Scan(dest ...any) error
}

func scanSeat(row rowScanner) (domain.Seat, error) {
	var s domain.Seat
	err := row.Scan(&s.ID, &s.EventID, &s.Section, &s.Row, &s.Number, &s.Status, &s.PriceMinor)
	return s, err
}

func scanSeatReservation(row rowScanner) (domain.SeatReservation, error) {
	var r domain.SeatReservation
	err := row.Scan(&r.BookingID, &r.EventID, &r.SeatIDs, &r.Status)
	return r, err
}

const eventColumns = `id, name, description, venue, starts_at, ends_at, created_at, status, cancel_reason, status_changed_at`

func scanEvent(row rowScanner) (domain.Event, error) {
	var e domain.Event
	var status string
	err := row.Scan(&e.ID, &e.Name, &e.Description, &e.Venue, &e.StartsAt, &e.EndsAt, &e.CreatedAt,
		&status, &e.CancelReason, &e.StatusChangedAt)
	e.Status = domain.EventStatus(status)
	return e, err
}

var likeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

func eventPredicate(f domain.EventFilter) (string, []any) {
	conditions := []string{"TRUE"}
	var args []any
	if f.UpcomingOnly {
		conditions = append(conditions, "ends_at > now()")
	}
	if f.PastOnly {
		conditions = append(conditions, "ends_at <= now()")
	}
	if f.NameContains != "" {
		args = append(args, likeEscaper.Replace(f.NameContains))
		conditions = append(conditions, fmt.Sprintf(`name ILIKE '%%' || $%d || '%%' ESCAPE '\'`, len(args)))
	}
	if len(f.Statuses) > 0 {
		statuses := make([]string, 0, len(f.Statuses))
		for _, s := range f.Statuses {
			statuses = append(statuses, string(s))
		}
		args = append(args, statuses)
		conditions = append(conditions, fmt.Sprintf("status = ANY($%d)", len(args)))
	}
	return strings.Join(conditions, " AND "), args
}

func (r *Repository) ListEvents(ctx context.Context, tx pgx.Tx, f domain.EventFilter, p domain.Pagination) ([]domain.Event, int, error) {
	where, args := eventPredicate(f)

	var total int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM events WHERE `+where, args...,
	).Scan(&total); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count events: %w", err)}
	}

	query := fmt.Sprintf(`
		SELECT %s
		FROM events
		WHERE %s
		ORDER BY created_at DESC, id DESC
		LIMIT $%d OFFSET $%d`, eventColumns, where, len(args)+1, len(args)+2)

	rows, err := tx.Query(ctx, query, append(args, p.Limit, p.Offset)...)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("query events: %w", err)}
	}
	defer rows.Close()

	var events []domain.Event
	for rows.Next() {
		e, err := scanEvent(rows)
		if err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan event: %w", err)}
		}
		events = append(events, e)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate events: %w", err)}
	}

	return events, total, nil
}

func (r *Repository) GetEvent(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error) {
	return queryEvent(ctx, tx, id, "")
}

func queryEvent(ctx context.Context, tx pgx.Tx, id uuid.UUID, lockClause string) (domain.Event, error) {
	e, err := scanEvent(tx.QueryRow(ctx, `SELECT `+eventColumns+` FROM events WHERE id = $1 `+lockClause, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Event{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Event{}, &domain.RepositoryError{Err: fmt.Errorf("query event: %w", err)}
	}

	return e, nil
}

func (r *Repository) CreateEventWithSeats(ctx context.Context, tx pgx.Tx, e domain.Event, seats []domain.Seat) error {
	if _, err := tx.Exec(ctx,
		`INSERT INTO events (id, name, description, venue, starts_at, ends_at, created_at, status, cancel_reason, status_changed_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
		e.ID, e.Name, e.Description, e.Venue, e.StartsAt, e.EndsAt, e.CreatedAt, string(e.Status), e.CancelReason, e.StatusChangedAt,
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("insert event: %w", err)}
	}

	if _, err := tx.CopyFrom(ctx,
		pgx.Identifier{"seats"},
		[]string{"id", "event_id", "section", "row", "number", "status", "price_minor"},
		pgx.CopyFromSlice(len(seats), func(i int) ([]any, error) {
			s := seats[i]
			return []any{s.ID, s.EventID, s.Section, s.Row, s.Number, s.Status, s.PriceMinor}, nil
		}),
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("bulk insert seats: %w", err)}
	}

	return nil
}

func (r *Repository) InsertEventChange(ctx context.Context, tx pgx.Tx, c domain.EventChange) error {
	if _, err := tx.Exec(ctx,
		`INSERT INTO event_changes (id, event_id, actor_id, action, from_status, to_status, reason, changed_fields, occurred_at)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
		c.ID, c.EventID, c.ActorID, string(c.Action), statusText(c.FromStatus), statusText(c.ToStatus), c.Reason, c.ChangedFields, c.OccurredAt,
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("insert event_change: %w", err)}
	}
	return nil
}

func statusText(s *domain.EventStatus) *string {
	if s == nil {
		return nil
	}
	text := string(*s)
	return &text
}

func requireEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) error {
	var exists bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM events WHERE id = $1)`, eventID,
	).Scan(&exists); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("check event exists: %w", err)}
	}
	if !exists {
		return domain.ErrNotFound
	}
	return nil
}

func seatPredicate(eventID uuid.UUID, f domain.SeatFilter) (string, []any) {
	conditions := []string{"event_id = $1"}
	args := []any{eventID}
	if f.Section != nil {
		args = append(args, *f.Section)
		conditions = append(conditions, fmt.Sprintf("section = $%d", len(args)))
	}
	if f.IDs != nil {
		args = append(args, f.IDs)
		conditions = append(conditions, fmt.Sprintf("id = ANY($%d)", len(args)))
	}
	return strings.Join(conditions, " AND "), args
}

func (r *Repository) ListSeatsForEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, f domain.SeatFilter, p domain.Pagination) ([]domain.Seat, int, error) {
	if err := requireEvent(ctx, tx, eventID); err != nil {
		return nil, 0, err
	}

	where, args := seatPredicate(eventID, f)

	var total int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM seats WHERE `+where, args...,
	).Scan(&total); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count seats: %w", err)}
	}

	query := fmt.Sprintf(`
		SELECT id, event_id, section, row, number, status, price_minor
		FROM seats
		WHERE %s
		ORDER BY section, row, number, id
		LIMIT $%d OFFSET $%d`, where, len(args)+1, len(args)+2)

	rows, err := tx.Query(ctx, query, append(args, p.Limit, p.Offset)...)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("query seats: %w", err)}
	}
	defer rows.Close()

	var seats []domain.Seat
	for rows.Next() {
		s, err := scanSeat(rows)
		if err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan seat: %w", err)}
		}
		seats = append(seats, s)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate seats: %w", err)}
	}

	return seats, total, nil
}

func (r *Repository) ListSectionsForEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, p domain.Pagination) ([]domain.SectionSummary, int, error) {
	if err := requireEvent(ctx, tx, eventID); err != nil {
		return nil, 0, err
	}

	var total int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(DISTINCT section) FROM seats WHERE event_id = $1`, eventID,
	).Scan(&total); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count sections: %w", err)}
	}

	const query = `
		SELECT section, COUNT(*), COUNT(*) FILTER (WHERE status = $2), MIN(price_minor)
		FROM seats
		WHERE event_id = $1
		GROUP BY section
		ORDER BY section
		LIMIT $3 OFFSET $4`

	rows, err := tx.Query(ctx, query, eventID, domain.SeatAvailable, p.Limit, p.Offset)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("query sections: %w", err)}
	}
	defer rows.Close()

	var sections []domain.SectionSummary
	for rows.Next() {
		var s domain.SectionSummary
		if err := rows.Scan(&s.Name, &s.TotalSeats, &s.AvailableSeats, &s.MinPriceMinor); err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan section: %w", err)}
		}
		sections = append(sections, s)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate sections: %w", err)}
	}

	return sections, total, nil
}

func (r *Repository) LockSeatsForReservation(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, seatIDs []uuid.UUID) ([]domain.Seat, error) {
	if err := requireEvent(ctx, tx, eventID); err != nil {
		return nil, err
	}

	const query = `
		SELECT id, event_id, section, row, number, status, price_minor
		FROM seats
		WHERE event_id = $1 AND id = ANY($2)
		ORDER BY id
		FOR UPDATE`

	rows, err := tx.Query(ctx, query, eventID, seatIDs)
	if err != nil {
		return nil, &domain.RepositoryError{Err: fmt.Errorf("lock seats: %w", err)}
	}
	defer rows.Close()

	var seats []domain.Seat
	for rows.Next() {
		s, err := scanSeat(rows)
		if err != nil {
			return nil, &domain.RepositoryError{Err: fmt.Errorf("scan seat: %w", err)}
		}
		seats = append(seats, s)
	}
	if err := rows.Err(); err != nil {
		return nil, &domain.RepositoryError{Err: fmt.Errorf("iterate seats: %w", err)}
	}

	return seats, nil
}

func (r *Repository) UpdateSeatsStatus(ctx context.Context, tx pgx.Tx, seatIDs []uuid.UUID, status string) error {
	if _, err := tx.Exec(ctx,
		`UPDATE seats SET status = $1 WHERE id = ANY($2)`,
		status, seatIDs,
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("update seats status: %w", err)}
	}
	return nil
}

func (r *Repository) CreateSeatReservation(ctx context.Context, tx pgx.Tx, reservation domain.SeatReservation) (bool, error) {
	tag, err := tx.Exec(ctx,
		`INSERT INTO seat_reservations (booking_id, event_id, seat_ids, status) VALUES ($1, $2, $3, $4)
		 ON CONFLICT (booking_id) DO NOTHING`,
		reservation.BookingID, reservation.EventID, reservation.SeatIDs, reservation.Status,
	)
	if err != nil {
		return false, &domain.RepositoryError{Err: fmt.Errorf("insert seat_reservation: %w", err)}
	}
	return tag.RowsAffected() == 1, nil
}

func (r *Repository) LockSeatReservation(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID) (domain.SeatReservation, error) {
	const query = `
		SELECT booking_id, event_id, seat_ids, status
		FROM seat_reservations
		WHERE booking_id = $1
		FOR UPDATE`

	res, err := scanSeatReservation(tx.QueryRow(ctx, query, bookingID))
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.SeatReservation{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.SeatReservation{}, &domain.RepositoryError{Err: fmt.Errorf("lock seat_reservation: %w", err)}
	}

	return res, nil
}

func (r *Repository) ListStaleHeldReservations(ctx context.Context, tx pgx.Tx, olderThanSecs int) ([]domain.SeatReservation, int, error) {
	const countQuery = `
		SELECT COUNT(*)
		FROM seat_reservations
		WHERE status = 'held' AND created_at < now() - make_interval(secs => $1)`

	var total int
	if err := tx.QueryRow(ctx, countQuery, float64(olderThanSecs)).Scan(&total); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count stale held reservations: %w", err)}
	}

	const query = `
		SELECT booking_id, event_id, seat_ids, status
		FROM seat_reservations
		WHERE status = 'held' AND created_at < now() - make_interval(secs => $1)
		ORDER BY created_at
		LIMIT 100`

	rows, err := tx.Query(ctx, query, float64(olderThanSecs))
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("list stale held reservations: %w", err)}
	}
	defer rows.Close()

	var reservations []domain.SeatReservation
	for rows.Next() {
		res, err := scanSeatReservation(rows)
		if err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan seat_reservation: %w", err)}
		}
		reservations = append(reservations, res)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate seat_reservations: %w", err)}
	}

	return reservations, total, nil
}

func (r *Repository) UpdateSeatReservationStatus(ctx context.Context, tx pgx.Tx, bookingID uuid.UUID, status string) error {
	if _, err := tx.Exec(ctx,
		`UPDATE seat_reservations SET status = $1, updated_at = now() WHERE booking_id = $2`,
		status, bookingID,
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("update seat_reservation status: %w", err)}
	}
	return nil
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
		return &domain.RepositoryError{Err: fmt.Errorf("insert outbox event: %w", err)}
	}

	if _, err := tx.Exec(ctx, `DELETE FROM outbox_events WHERE id = $1`, ev.EventID()); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("delete outbox event: %w", err)}
	}

	return nil
}

func (r *Repository) MarkEventProcessed(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) (bool, error) {
	tag, err := tx.Exec(ctx,
		`INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING`,
		eventID,
	)
	if err != nil {
		return false, &domain.RepositoryError{Err: fmt.Errorf("mark processed_events: %w", err)}
	}
	return tag.RowsAffected() == 0, nil
}

func (r *Repository) ListAdminEvents(ctx context.Context, tx pgx.Tx, f domain.EventFilter, p domain.Pagination) ([]domain.AdminEvent, int, error) {
	events, total, err := r.ListEvents(ctx, tx, f, p)
	if err != nil || len(events) == 0 {
		return nil, total, err
	}

	ids := make([]uuid.UUID, len(events))
	page := make([]domain.AdminEvent, len(events))
	counts := make(map[uuid.UUID]*domain.SeatCounts, len(events))
	for i, e := range events {
		ids[i] = e.ID
		page[i] = domain.AdminEvent{Event: e}
		counts[e.ID] = &page[i].Seats
	}

	rows, err := tx.Query(ctx,
		`SELECT event_id, status, count(*) FROM seats WHERE event_id = ANY($1) GROUP BY 1, 2`, ids)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count seats by event: %w", err)}
	}
	defer rows.Close()

	for rows.Next() {
		var g domain.SeatGroup
		if err := rows.Scan(&g.EventID, &g.Status, &g.Seats); err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan seat count: %w", err)}
		}
		counts[g.EventID].Add(g.Status, g.Seats)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate seat counts: %w", err)}
	}

	return page, total, nil
}

func (r *Repository) SummarizeEvent(ctx context.Context, tx pgx.Tx, eventID uuid.UUID) ([]domain.SeatGroup, error) {
	if err := requireEvent(ctx, tx, eventID); err != nil {
		return nil, err
	}

	const query = `
		SELECT section, status, count(*), LEAST(sum(price_minor), 9223372036854775807)::bigint
		FROM seats
		WHERE event_id = $1
		GROUP BY section, status
		ORDER BY section, status`

	rows, err := tx.Query(ctx, query, eventID)
	if err != nil {
		return nil, &domain.RepositoryError{Err: fmt.Errorf("summarize seats: %w", err)}
	}
	defer rows.Close()

	var groups []domain.SeatGroup
	for rows.Next() {
		g := domain.SeatGroup{EventID: eventID}
		if err := rows.Scan(&g.Section, &g.Status, &g.Seats, &g.ValueMinor); err != nil {
			return nil, &domain.RepositoryError{Err: fmt.Errorf("scan seat summary: %w", err)}
		}
		groups = append(groups, g)
	}
	if err := rows.Err(); err != nil {
		return nil, &domain.RepositoryError{Err: fmt.Errorf("iterate seat summary: %w", err)}
	}

	return groups, nil
}

func (r *Repository) ListEventChanges(ctx context.Context, tx pgx.Tx, eventID uuid.UUID, p domain.Pagination) ([]domain.EventChange, int, error) {
	if err := requireEvent(ctx, tx, eventID); err != nil {
		return nil, 0, err
	}

	var total int
	if err := tx.QueryRow(ctx,
		`SELECT COUNT(*) FROM event_changes WHERE event_id = $1`, eventID,
	).Scan(&total); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("count event_changes: %w", err)}
	}

	const query = `
		SELECT id, event_id, actor_id, action, from_status, to_status, reason, changed_fields, occurred_at
		FROM event_changes
		WHERE event_id = $1
		ORDER BY occurred_at DESC, id DESC
		LIMIT $2 OFFSET $3`

	rows, err := tx.Query(ctx, query, eventID, p.Limit, p.Offset)
	if err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("query event_changes: %w", err)}
	}
	defer rows.Close()

	var changes []domain.EventChange
	for rows.Next() {
		var c domain.EventChange
		var action string
		var from, to *string
		if err := rows.Scan(&c.ID, &c.EventID, &c.ActorID, &action, &from, &to, &c.Reason, &c.ChangedFields, &c.OccurredAt); err != nil {
			return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("scan event_change: %w", err)}
		}
		c.Action, c.FromStatus, c.ToStatus = domain.EventChangeAction(action), statusOf(from), statusOf(to)
		changes = append(changes, c)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, &domain.RepositoryError{Err: fmt.Errorf("iterate event_changes: %w", err)}
	}

	return changes, total, nil
}

func statusOf(text *string) *domain.EventStatus {
	if text == nil {
		return nil
	}
	status := domain.EventStatus(*text)
	return &status
}

func (r *Repository) GetEventForKeyShare(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error) {
	return queryEvent(ctx, tx, id, "FOR KEY SHARE")
}

func (r *Repository) LockEvent(ctx context.Context, tx pgx.Tx, id uuid.UUID) (domain.Event, error) {
	return queryEvent(ctx, tx, id, "FOR UPDATE")
}

func (r *Repository) UpdateEvent(ctx context.Context, tx pgx.Tx, e domain.Event) error {
	if _, err := tx.Exec(ctx,
		`UPDATE events SET name = $2, description = $3, venue = $4, starts_at = $5, ends_at = $6,
		        status = $7, cancel_reason = $8, status_changed_at = $9
		 WHERE id = $1`,
		e.ID, e.Name, e.Description, e.Venue, e.StartsAt, e.EndsAt, string(e.Status), e.CancelReason, e.StatusChangedAt,
	); err != nil {
		return &domain.RepositoryError{Err: fmt.Errorf("update event: %w", err)}
	}
	return nil
}
