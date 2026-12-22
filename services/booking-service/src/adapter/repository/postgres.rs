use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::{PgConnection, Postgres, QueryBuilder};
use uuid::Uuid;

use crate::domain::{
    AdminRecord, Booking, BookingError, BookingFilter, BookingStatus, BookingTally, Discount,
    DiscountStatus, DomainEvent, Pagination,
};
use crate::platform::port::{database_error, BookingRepository, Tx};

#[derive(Default)]
pub struct PostgresBookingRepository;

impl PostgresBookingRepository {
    pub fn new() -> Self {
        Self
    }
}

macro_rules! booking_columns {
    () => {
        "SELECT id, user_id, event_id, seat_ids, status, failure_reason, hold_expires_at, \
         subtotal_minor, discount_request_id, discount_status, discount_stars, \
         discount_percent, discount_minor, discount_reason, cancelled_by, cancel_note, \
         checked_in_at, checked_in_by, created_at, updated_at, reap_quarantined_at, payment_requested_at \
         FROM bookings "
    };
}

macro_rules! select_bookings {
    ($clauses:literal) => {
        concat!(booking_columns!(), $clauses)
    };
}

async fn load_claimed(conn: &mut PgConnection, id: Uuid) -> Result<Booking, BookingError> {
    let row = sqlx::query_as::<_, BookingRow>(select_bookings!("WHERE id = $1"))
        .bind(id)
        .fetch_one(&mut *conn)
        .await
        .map_err(|err| match err {
            sqlx::Error::ColumnDecode { .. } | sqlx::Error::Decode(_) => {
                BookingError::UnreadableBooking {
                    booking_id: id,
                    reason: err.to_string(),
                }
            }
            other => {
                let sqlstate = other
                    .as_database_error()
                    .and_then(|d| d.code())
                    .map(|c| c.into_owned());
                BookingError::ClaimedRowFailed {
                    booking_id: id,
                    message: other.to_string(),
                    sqlstate,
                }
            }
        })?;
    Booking::try_from(row).map_err(|err| BookingError::UnreadableBooking {
        booking_id: id,
        reason: err.to_string(),
    })
}

async fn oldest_open_booking_of_closed_events(
    conn: &mut PgConnection,
    excluded: &[Uuid],
) -> Result<Option<Uuid>, BookingError> {
    sqlx::query_scalar(
        "SELECT oldest.id FROM event_closures c CROSS JOIN LATERAL (\
         SELECT id, created_at FROM bookings \
         WHERE event_id = c.event_id AND status IN ('pending', 'held', 'confirmed') \
         AND (status <> 'pending' OR reap_quarantined_at IS NULL) \
         AND id <> ALL($1) ORDER BY created_at, id LIMIT 1) AS oldest \
         ORDER BY oldest.created_at, oldest.id LIMIT 1",
    )
    .bind(excluded.to_vec())
    .fetch_optional(&mut *conn)
    .await
    .map_err(database_error)
}

async fn lock_open_booking(conn: &mut PgConnection, id: Uuid) -> Result<bool, BookingError> {
    let locked: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM bookings WHERE id = $1 AND status IN ('pending', 'held', 'confirmed') \
         AND (status <> 'pending' OR reap_quarantined_at IS NULL) FOR UPDATE SKIP LOCKED",
    )
    .bind(id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(database_error)?;

    Ok(locked.is_some())
}

fn event_closure_lock_key(event_id: Uuid) -> String {
    format!("event-closure:{event_id}")
}

#[derive(sqlx::FromRow)]
struct BookingRow {
    id: Uuid,
    user_id: Uuid,
    event_id: Uuid,
    seat_ids: Vec<Uuid>,
    status: String,
    failure_reason: Option<String>,
    hold_expires_at: Option<DateTime<Utc>>,
    subtotal_minor: Option<i64>,
    discount_request_id: Option<Uuid>,
    discount_status: Option<String>,
    discount_stars: Option<i64>,
    discount_percent: Option<i32>,
    discount_minor: Option<i64>,
    discount_reason: Option<String>,
    cancelled_by: Option<Uuid>,
    cancel_note: Option<String>,
    checked_in_at: Option<DateTime<Utc>>,
    checked_in_by: Option<Uuid>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    reap_quarantined_at: Option<DateTime<Utc>>,
    payment_requested_at: Option<DateTime<Utc>>,
}

impl BookingRow {
    fn discount(&mut self) -> Result<Option<Discount>, BookingError> {
        let Some(status) = self.discount_status.take() else {
            return Ok(None);
        };
        let (Some(request_id), Some(stars)) = (self.discount_request_id, self.discount_stars)
        else {
            return Err(BookingError::IncompleteDiscount);
        };
        Ok(Some(Discount {
            request_id,
            status: DiscountStatus::parse(&status)?,
            stars,
            percent: self.discount_percent,
            discount_minor: self.discount_minor,
            reason: self.discount_reason.take(),
        }))
    }
}

impl TryFrom<BookingRow> for Booking {
    type Error = BookingError;

    fn try_from(mut row: BookingRow) -> Result<Self, Self::Error> {
        let discount = row.discount()?;
        let reap_quarantined = row.reap_quarantined_at.is_some();
        let mut booking = Booking::from_persisted(
            row.id,
            row.user_id,
            row.event_id,
            row.seat_ids,
            BookingStatus::parse(&row.status)?,
            row.failure_reason,
            row.hold_expires_at,
            row.subtotal_minor,
            discount,
            AdminRecord {
                cancelled_by: row.cancelled_by,
                cancel_note: row.cancel_note,
                checked_in_at: row.checked_in_at,
                checked_in_by: row.checked_in_by,
            },
            row.created_at,
            row.updated_at,
        );
        booking.reap_quarantined = reap_quarantined;
        booking.payment_requested_at = row.payment_requested_at;
        Ok(booking)
    }
}

#[derive(sqlx::FromRow)]
struct TallyRow {
    status: String,
    discount_status: Option<String>,
    checked_in: bool,
    bookings: i64,
    seats: i64,
    subtotal_minor: Option<i64>,
    discount_minor: Option<i64>,
}

impl TryFrom<TallyRow> for BookingTally {
    type Error = BookingError;

    fn try_from(row: TallyRow) -> Result<Self, Self::Error> {
        Ok(BookingTally {
            status: BookingStatus::parse(&row.status)?,
            discount_status: row
                .discount_status
                .as_deref()
                .map(DiscountStatus::parse)
                .transpose()?,
            checked_in: row.checked_in,
            bookings: row.bookings,
            seats: row.seats,
            subtotal_minor: row.subtotal_minor,
            discount_minor: row.discount_minor,
        })
    }
}

fn push_filter(query: &mut QueryBuilder<'_, Postgres>, filter: BookingFilter) {
    query.push("WHERE TRUE");
    if let Some(event_id) = filter.event_id {
        query.push(" AND event_id = ").push_bind(event_id);
    }
    if let Some(user_id) = filter.user_id {
        query.push(" AND user_id = ").push_bind(user_id);
    }
    if let Some(status) = filter.status {
        query.push(" AND status = ").push_bind(status.as_str());
    }
    match filter.checked_in {
        Some(true) => {
            query.push(" AND checked_in_at IS NOT NULL");
        }
        Some(false) => {
            query.push(" AND checked_in_at IS NULL");
        }
        None => {}
    }
}

impl PostgresBookingRepository {
    async fn fetch_booking(
        &self,
        conn: &mut PgConnection,
        sql: &str,
        id: Uuid,
    ) -> Result<Booking, BookingError> {
        let row = sqlx::query_as::<_, BookingRow>(sql)
            .bind(id)
            .fetch_optional(&mut *conn)
            .await
            .map_err(database_error)?;

        row.map(Booking::try_from)
            .transpose()?
            .ok_or(BookingError::NotFound)
    }
}

#[async_trait]
impl BookingRepository for PostgresBookingRepository {
    async fn find_by_id_for_user(
        &self,
        tx: &mut Tx,
        id: Uuid,
        user_id: Uuid,
    ) -> Result<Booking, BookingError> {
        let conn = tx.conn();
        let row =
            sqlx::query_as::<_, BookingRow>(select_bookings!("WHERE id = $1 AND user_id = $2"))
                .bind(id)
                .bind(user_id)
                .fetch_optional(&mut *conn)
                .await
                .map_err(database_error)?;

        row.map(Booking::try_from)
            .transpose()?
            .ok_or(BookingError::NotFound)
    }

    async fn find_for_update(&self, tx: &mut Tx, id: Uuid) -> Result<Booking, BookingError> {
        let conn = tx.conn();
        self.fetch_booking(conn, select_bookings!("WHERE id = $1 FOR UPDATE"), id)
            .await
    }

    async fn find_for_update_by_user(
        &self,
        tx: &mut Tx,
        id: Uuid,
        user_id: Uuid,
    ) -> Result<Booking, BookingError> {
        let conn = tx.conn();
        let row = sqlx::query_as::<_, BookingRow>(select_bookings!(
            "WHERE id = $1 AND user_id = $2 FOR UPDATE"
        ))
        .bind(id)
        .bind(user_id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(database_error)?;

        row.map(Booking::try_from)
            .transpose()?
            .ok_or(BookingError::NotFound)
    }

    async fn lock_held_seat_count(
        &self,
        tx: &mut Tx,
        user_id: Uuid,
        event_id: Uuid,
    ) -> Result<i64, BookingError> {
        let conn = tx.conn();
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("seat-limit:{user_id}:{event_id}"))
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;

        sqlx::query_scalar::<_, i64>(
            "SELECT COALESCE(sum(cardinality(seat_ids)), 0)::BIGINT FROM bookings \
             WHERE user_id = $1 AND event_id = $2 AND status IN ('pending', 'held', 'confirmed')",
        )
        .bind(user_id)
        .bind(event_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)
    }

    async fn claim_oldest_stale_pending(
        &self,
        tx: &mut Tx,
        older_than_secs: i64,
        excluded: &[Uuid],
    ) -> Result<Option<Booking>, BookingError> {
        let conn = tx.conn();
        let id: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM bookings WHERE status = 'pending' AND reap_quarantined_at IS NULL \
             AND created_at < now() - make_interval(secs => $1) AND id <> ALL($2) \
             AND NOT EXISTS (SELECT 1 FROM event_closures c WHERE c.event_id = bookings.event_id) \
             ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",
        )
        .bind(older_than_secs as f64)
        .bind(excluded.to_vec())
        .fetch_optional(&mut *conn)
        .await
        .map_err(database_error)?;

        match id {
            Some(id) => load_claimed(conn, id).await.map(Some),
            None => Ok(None),
        }
    }

    async fn claim_oldest_expired_hold(
        &self,
        tx: &mut Tx,
        now: DateTime<Utc>,
        excluded: &[Uuid],
    ) -> Result<Option<Booking>, BookingError> {
        let conn = tx.conn();
        let id: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM bookings WHERE status = 'held' \
             AND hold_expires_at <= $1 AND id <> ALL($2) \
             AND NOT EXISTS (SELECT 1 FROM event_closures c WHERE c.event_id = bookings.event_id) \
             ORDER BY hold_expires_at FOR UPDATE SKIP LOCKED LIMIT 1",
        )
        .bind(now)
        .bind(excluded.to_vec())
        .fetch_optional(&mut *conn)
        .await
        .map_err(database_error)?;

        match id {
            Some(id) => load_claimed(conn, id).await.map(Some),
            None => Ok(None),
        }
    }

    async fn count_oversold_seats(&self, tx: &mut Tx) -> Result<i64, BookingError> {
        let conn = tx.conn();
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM ( \
                 SELECT 1 FROM bookings, unnest(seat_ids) AS seat_id \
                 WHERE status = 'confirmed' \
                 GROUP BY event_id, seat_id \
                 HAVING count(*) > 1 \
             ) oversold",
        )
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)
    }

    async fn count_stuck(
        &self,
        tx: &mut Tx,
        pending_older_than_secs: i64,
        hold_overdue_secs: i64,
    ) -> Result<i64, BookingError> {
        let conn = tx.conn();
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM bookings \
             WHERE (status = 'pending' AND created_at < now() - make_interval(secs => $1)) \
                OR (status = 'held' AND hold_expires_at < now() - make_interval(secs => $2))",
        )
        .bind(pending_older_than_secs as f64)
        .bind(hold_overdue_secs as f64)
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)
    }

    async fn list_for_user(
        &self,
        tx: &mut Tx,
        user_id: Uuid,
        pagination: Pagination,
    ) -> Result<(Vec<Booking>, i64), BookingError> {
        let conn = tx.conn();
        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM bookings WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(&mut *conn)
            .await
            .map_err(database_error)?;

        let rows = sqlx::query_as::<_, BookingRow>(select_bookings!(
            "WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3"
        ))
        .bind(user_id)
        .bind(pagination.limit)
        .bind(pagination.offset)
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;

        let bookings = rows
            .into_iter()
            .map(Booking::try_from)
            .collect::<Result<Vec<_>, _>>()?;

        Ok((bookings, total))
    }

    async fn create(&self, tx: &mut Tx, booking: &Booking) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query(
            "INSERT INTO bookings (id, user_id, event_id, seat_ids, status, created_at, updated_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(booking.id)
        .bind(booking.user_id)
        .bind(booking.event_id)
        .bind(&booking.seat_ids)
        .bind(booking.status.as_str())
        .bind(booking.created_at)
        .bind(booking.updated_at)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn update_status(&self, tx: &mut Tx, booking: &Booking) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query(
            "UPDATE bookings SET status = $1, failure_reason = $2, hold_expires_at = $3, updated_at = $4 \
             WHERE id = $5",
        )
        .bind(booking.status.as_str())
        .bind(&booking.failure_reason)
        .bind(booking.hold_expires_at)
        .bind(booking.updated_at)
        .bind(booking.id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn update_pricing(&self, tx: &mut Tx, booking: &Booking) -> Result<(), BookingError> {
        let conn = tx.conn();
        let discount = booking.discount.as_ref();
        sqlx::query(
            "UPDATE bookings SET subtotal_minor = $1, discount_request_id = $2, \
             discount_status = $3, discount_stars = $4, discount_percent = $5, \
             discount_minor = $6, discount_reason = $7 \
             WHERE id = $8",
        )
        .bind(booking.subtotal_minor)
        .bind(discount.map(|d| d.request_id))
        .bind(discount.map(|d| d.status.as_str()))
        .bind(discount.map(|d| d.stars))
        .bind(discount.and_then(|d| d.percent))
        .bind(discount.and_then(|d| d.discount_minor))
        .bind(discount.and_then(|d| d.reason.as_deref()))
        .bind(booking.id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn update_payment_requested(
        &self,
        tx: &mut Tx,
        booking: &Booking,
    ) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query("UPDATE bookings SET payment_requested_at = $1, updated_at = $2 WHERE id = $3")
            .bind(booking.payment_requested_at)
            .bind(booking.updated_at)
            .bind(booking.id)
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;

        Ok(())
    }

    async fn update_admin_cancel(
        &self,
        tx: &mut Tx,
        booking: &Booking,
    ) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query(
            "UPDATE bookings SET status = $1, failure_reason = $2, hold_expires_at = $3, \
             cancelled_by = $4, cancel_note = $5, updated_at = $6 WHERE id = $7",
        )
        .bind(booking.status.as_str())
        .bind(&booking.failure_reason)
        .bind(booking.hold_expires_at)
        .bind(booking.admin.cancelled_by)
        .bind(&booking.admin.cancel_note)
        .bind(booking.updated_at)
        .bind(booking.id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn update_check_in(&self, tx: &mut Tx, booking: &Booking) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query(
            "UPDATE bookings SET checked_in_at = $1, checked_in_by = $2, updated_at = $3 \
             WHERE id = $4",
        )
        .bind(booking.admin.checked_in_at)
        .bind(booking.admin.checked_in_by)
        .bind(booking.updated_at)
        .bind(booking.id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn mark_processed(&self, tx: &mut Tx, event_id: Uuid) -> Result<bool, BookingError> {
        let conn = tx.conn();
        let result = sqlx::query(
            "INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT DO NOTHING",
        )
        .bind(event_id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(result.rows_affected() == 0)
    }

    async fn write_outbox(&self, tx: &mut Tx, event: &DomainEvent) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query(
            "INSERT INTO outbox_events (id, aggregate_id, aggregate_type, event_type, payload) \
             VALUES ($1, $2, $3, $4, $5)",
        )
        .bind(event.event_id())
        .bind(event.aggregate_id())
        .bind(event.aggregate_type())
        .bind(event.event_type())
        .bind(event.payload())
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        sqlx::query("DELETE FROM outbox_events WHERE id = $1")
            .bind(event.event_id())
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;

        Ok(())
    }

    async fn find_by_id(&self, tx: &mut Tx, id: Uuid) -> Result<Booking, BookingError> {
        let conn = tx.conn();
        self.fetch_booking(conn, select_bookings!("WHERE id = $1"), id)
            .await
    }

    async fn list_filtered(
        &self,
        tx: &mut Tx,
        filter: BookingFilter,
        pagination: Pagination,
    ) -> Result<(Vec<Booking>, i64), BookingError> {
        let conn = tx.conn();
        let mut count = QueryBuilder::<Postgres>::new("SELECT COUNT(*) FROM bookings ");
        push_filter(&mut count, filter);
        let total: i64 = count
            .build_query_scalar()
            .fetch_one(&mut *conn)
            .await
            .map_err(database_error)?;

        let mut page = QueryBuilder::<Postgres>::new(booking_columns!());
        push_filter(&mut page, filter);
        page.push(" ORDER BY created_at DESC, id DESC LIMIT ")
            .push_bind(pagination.limit)
            .push(" OFFSET ")
            .push_bind(pagination.offset);
        let rows = page
            .build_query_as::<BookingRow>()
            .fetch_all(&mut *conn)
            .await
            .map_err(database_error)?;

        let bookings = rows
            .into_iter()
            .map(Booking::try_from)
            .collect::<Result<Vec<_>, _>>()?;

        Ok((bookings, total))
    }

    async fn tally_for_event(
        &self,
        tx: &mut Tx,
        event_id: Uuid,
    ) -> Result<Vec<BookingTally>, BookingError> {
        let conn = tx.conn();
        let rows = sqlx::query_as::<_, TallyRow>(
            "SELECT status, discount_status, checked_in_at IS NOT NULL AS checked_in, \
             count(*) AS bookings, \
             COALESCE(sum(cardinality(seat_ids)), 0)::BIGINT AS seats, \
             (CASE WHEN sum(subtotal_minor) > 9223372036854775807 THEN 9223372036854775807 \
              ELSE sum(subtotal_minor) END)::BIGINT AS subtotal_minor, \
             (CASE WHEN sum(discount_minor) > 9223372036854775807 THEN 9223372036854775807 \
              ELSE sum(discount_minor) END)::BIGINT AS discount_minor \
             FROM bookings WHERE event_id = $1 \
             GROUP BY status, discount_status, checked_in_at IS NOT NULL",
        )
        .bind(event_id)
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;

        rows.into_iter().map(BookingTally::try_from).collect()
    }

    async fn record_event_closure(
        &self,
        tx: &mut Tx,
        event_id: Uuid,
        reason: &str,
        closed_at: DateTime<Utc>,
    ) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(event_closure_lock_key(event_id))
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;
        sqlx::query(
            "INSERT INTO event_closures (event_id, reason, closed_at) VALUES ($1, $2, $3) \
             ON CONFLICT (event_id) DO NOTHING",
        )
        .bind(event_id)
        .bind(reason)
        .bind(closed_at)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(())
    }

    async fn lock_event_closures_shared(
        &self,
        tx: &mut Tx,
        event_id: Uuid,
    ) -> Result<(), BookingError> {
        let conn = tx.conn();
        sqlx::query("SELECT pg_advisory_xact_lock_shared(hashtextextended($1, 0))")
            .bind(event_closure_lock_key(event_id))
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;

        Ok(())
    }

    async fn is_event_closed(&self, tx: &mut Tx, event_id: Uuid) -> Result<bool, BookingError> {
        let conn = tx.conn();
        sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM event_closures WHERE event_id = $1)",
        )
        .bind(event_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)
    }

    async fn claim_open_booking_of_closed_event(
        &self,
        tx: &mut Tx,
        excluded: &[Uuid],
    ) -> Result<Option<Booking>, BookingError> {
        let conn = tx.conn();
        let mut passed_over = excluded.to_vec();
        while let Some(id) = oldest_open_booking_of_closed_events(conn, &passed_over).await? {
            if lock_open_booking(conn, id).await? {
                return load_claimed(conn, id).await.map(Some);
            }
            passed_over.push(id);
        }

        Ok(None)
    }

    async fn quarantine_booking(
        &self,
        tx: &mut Tx,
        booking_id: Uuid,
    ) -> Result<bool, BookingError> {
        let conn = tx.conn();
        let affected = sqlx::query(
            "UPDATE bookings SET reap_quarantined_at = now() \
             WHERE id = $1 AND status = 'pending' AND reap_quarantined_at IS NULL",
        )
        .bind(booking_id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?
        .rows_affected();

        Ok(affected > 0)
    }

    async fn count_open_bookings_of_closed_events(&self, tx: &mut Tx) -> Result<i64, BookingError> {
        let conn = tx.conn();
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM bookings JOIN event_closures USING (event_id) \
             WHERE status IN ('pending', 'held', 'confirmed')",
        )
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)
    }
}
