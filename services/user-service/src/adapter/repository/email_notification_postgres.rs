use async_trait::async_trait;
use chrono::{DateTime, Duration, Utc};
use uuid::Uuid;

use crate::domain::{
    ClaimedEmail, EmailKind, EmailNotification, EmailStatus, RescheduleNotice, UserError,
};
use crate::platform::port::{database_error, EmailNotificationRepository, Tx};

const EVENT_LOCK_TIMEOUT: &str = "5s";

#[derive(Default)]
pub struct PostgresEmailNotificationRepository;

impl PostgresEmailNotificationRepository {
    pub fn new() -> Self {
        Self
    }
}

#[derive(sqlx::FromRow)]
struct ClaimedRow {
    id: Uuid,
    kind: String,
    attempts: i32,
    address: String,
    payload: serde_json::Value,
}

impl TryFrom<ClaimedRow> for ClaimedEmail {
    type Error = UserError;

    fn try_from(row: ClaimedRow) -> Result<Self, UserError> {
        let kind = EmailKind::parse(&row.kind)
            .ok_or_else(|| UserError::repository(format!("unknown email kind {:?}", row.kind)))?;
        Ok(ClaimedEmail {
            id: row.id,
            kind,
            attempts: row.attempts,
            to: row.address,
            payload: row.payload,
        })
    }
}

async fn set_lock_timeout(conn: &mut sqlx::PgConnection) -> Result<(), UserError> {
    sqlx::query("SELECT set_config('lock_timeout', $1, true)")
        .bind(EVENT_LOCK_TIMEOUT)
        .execute(conn)
        .await
        .map_err(database_error)?;
    Ok(())
}

fn seconds(duration: Duration) -> f64 {
    duration.num_milliseconds() as f64 / 1000.0
}

async fn finish_claim(
    tx: &mut Tx,
    id: Uuid,
    attempts: i32,
    status: &str,
) -> Result<bool, UserError> {
    let result = sqlx::query(
        "UPDATE email_notifications \
         SET status = $3, sent_at = CASE WHEN $3 = 'sent' THEN now() ELSE sent_at END \
         WHERE id = $1 AND attempts = $2 AND status = 'pending'",
    )
    .bind(id)
    .bind(attempts)
    .bind(status)
    .execute(&mut *tx.conn())
    .await
    .map_err(database_error)?;
    Ok(result.rows_affected() == 1)
}

#[async_trait]
impl EmailNotificationRepository for PostgresEmailNotificationRepository {
    async fn bound_lock_wait(&self, tx: &mut Tx) -> Result<(), UserError> {
        set_lock_timeout(tx.conn()).await
    }

    async fn lock_event(&self, tx: &mut Tx, ticketed_event_id: Uuid) -> Result<(), UserError> {
        let conn = tx.conn();
        set_lock_timeout(&mut *conn).await?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("event-emails:{ticketed_event_id}"))
            .execute(&mut *conn)
            .await
            .map_err(database_error)?;
        Ok(())
    }

    async fn withdraw_pending_for_event(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
    ) -> Result<u64, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET status = $3 \
             WHERE ticketed_event_id = $1 AND kind = $2 AND status = 'pending'",
        )
        .bind(ticketed_event_id)
        .bind(EmailKind::EventRescheduled.as_str())
        .bind(EmailStatus::Withdrawn.as_str())
        .execute(&mut *tx.conn())
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected())
    }

    async fn withdraw_pending_for_user_event(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
        user_id: Uuid,
    ) -> Result<u64, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET status = $4 \
             WHERE ticketed_event_id = $1 AND user_id = $2 AND kind = $3 AND status = 'pending'",
        )
        .bind(ticketed_event_id)
        .bind(user_id)
        .bind(EmailKind::EventRescheduled.as_str())
        .bind(EmailStatus::Withdrawn.as_str())
        .execute(&mut *tx.conn())
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected())
    }

    async fn record_reschedule(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
        source_event_id: Uuid,
        notice: &RescheduleNotice,
    ) -> Result<(), UserError> {
        sqlx::query(
            "INSERT INTO event_reschedule_notices (ticketed_event_id, source_event_id, payload) \
             VALUES ($1, $2, $3) \
             ON CONFLICT (ticketed_event_id) DO UPDATE \
             SET source_event_id = EXCLUDED.source_event_id, \
                 payload = EXCLUDED.payload, \
                 recorded_at = now()",
        )
        .bind(ticketed_event_id)
        .bind(source_event_id)
        .bind(sqlx::types::Json(notice))
        .execute(&mut *tx.conn())
        .await
        .map_err(database_error)?;
        Ok(())
    }

    async fn clear_reschedule(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
    ) -> Result<(), UserError> {
        sqlx::query("DELETE FROM event_reschedule_notices WHERE ticketed_event_id = $1")
            .bind(ticketed_event_id)
            .execute(&mut *tx.conn())
            .await
            .map_err(database_error)?;
        Ok(())
    }

    async fn queue_latest_reschedule_for_holder(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
        user_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<u64, UserError> {
        let conn = tx.conn();
        let latest = sqlx::query_as::<_, (Uuid, sqlx::types::Json<RescheduleNotice>)>(
            "SELECT source_event_id, payload FROM event_reschedule_notices \
             WHERE ticketed_event_id = $1",
        )
        .bind(ticketed_event_id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(database_error)?;
        let Some((source_event_id, sqlx::types::Json(notice))) = latest else {
            return Ok(0);
        };

        let Some(email) = EmailNotification::queued_for_late_holder(
            user_id,
            ticketed_event_id,
            source_event_id,
            notice,
            now,
        ) else {
            return Ok(0);
        };
        let result = sqlx::query(
            "INSERT INTO email_notifications \
                 (id, user_id, ticketed_event_id, kind, source_event_id, payload, \
                  status, attempts, next_attempt_at, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $8) \
             ON CONFLICT (source_event_id, user_id) DO UPDATE \
             SET status = 'pending', next_attempt_at = $8 \
             WHERE email_notifications.status = 'withdrawn' AND email_notifications.attempts = 0",
        )
        .bind(email.id)
        .bind(email.user_id)
        .bind(email.ticketed_event_id)
        .bind(email.kind.as_str())
        .bind(email.source_event_id)
        .bind(sqlx::types::Json(&email.payload))
        .bind(email.status.as_str())
        .bind(email.next_attempt_at)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected())
    }

    async fn queue_for_confirmed_holders(
        &self,
        tx: &mut Tx,
        ticketed_event_id: Uuid,
        source_event_id: Uuid,
        notice: &RescheduleNotice,
        now: DateTime<Utc>,
    ) -> Result<u64, UserError> {
        let conn = tx.conn();
        let holders = sqlx::query_scalar::<_, Uuid>(
            "SELECT DISTINCT user_id FROM membership_bookings \
             WHERE ticketed_event_id = $1 AND status = 'confirmed' \
             ORDER BY user_id",
        )
        .bind(ticketed_event_id)
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;
        if holders.is_empty() {
            return Ok(0);
        }

        let queued: Vec<EmailNotification> = holders
            .into_iter()
            .map(|user_id| {
                EmailNotification::queued_reschedule(
                    user_id,
                    ticketed_event_id,
                    source_event_id,
                    notice.clone(),
                    now,
                )
            })
            .collect();
        let ids: Vec<Uuid> = queued.iter().map(|e| e.id).collect();
        let user_ids: Vec<Uuid> = queued.iter().map(|e| e.user_id).collect();
        let result = sqlx::query(
            "INSERT INTO email_notifications \
                 (id, user_id, ticketed_event_id, kind, source_event_id, payload, \
                  status, attempts, next_attempt_at, created_at) \
             SELECT n.id, n.user_id, $3, $4, $5, $6, $7, 0, $8, $8 \
             FROM UNNEST($1::uuid[], $2::uuid[]) AS n(id, user_id) \
             ON CONFLICT (source_event_id, user_id) DO NOTHING",
        )
        .bind(ids)
        .bind(user_ids)
        .bind(ticketed_event_id)
        .bind(EmailKind::EventRescheduled.as_str())
        .bind(source_event_id)
        .bind(sqlx::types::Json(notice))
        .bind(EmailStatus::Pending.as_str())
        .bind(now)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected())
    }

    async fn claim_due(
        &self,
        tx: &mut Tx,
        max_attempts: i32,
        batch: i64,
        lease: Duration,
    ) -> Result<Vec<ClaimedEmail>, UserError> {
        let conn = tx.conn();
        sqlx::query(
            "WITH exhausted AS ( \
                 SELECT id FROM email_notifications \
                 WHERE status = 'pending' AND next_attempt_at <= now() AND attempts >= $1 \
                 FOR UPDATE SKIP LOCKED \
             ) \
             UPDATE email_notifications e \
             SET status = 'failed', last_error = 'attempts_exhausted' \
             FROM exhausted \
             WHERE e.id = exhausted.id",
        )
        .bind(max_attempts)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        let rows = sqlx::query_as::<_, ClaimedRow>(
            "WITH due AS ( \
                 SELECT e.id, u.email AS address \
                 FROM email_notifications e \
                 JOIN users u ON u.id = e.user_id \
                 WHERE e.status = 'pending' AND e.next_attempt_at <= now() AND e.attempts < $3 \
                 ORDER BY e.next_attempt_at \
                 LIMIT $1 \
                 FOR UPDATE OF e SKIP LOCKED \
             ) \
             UPDATE email_notifications e \
             SET attempts = e.attempts + 1, \
                 next_attempt_at = now() + make_interval(secs => $2) \
             FROM due \
             WHERE e.id = due.id \
             RETURNING e.id, e.kind, e.attempts, due.address, e.payload",
        )
        .bind(batch)
        .bind(seconds(lease))
        .bind(max_attempts)
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;

        rows.into_iter().map(ClaimedEmail::try_from).collect()
    }

    async fn mark_sent(&self, tx: &mut Tx, id: Uuid, attempts: i32) -> Result<bool, UserError> {
        finish_claim(tx, id, attempts, EmailStatus::Sent.as_str()).await
    }

    async fn mark_skipped(&self, tx: &mut Tx, id: Uuid, attempts: i32) -> Result<bool, UserError> {
        finish_claim(tx, id, attempts, EmailStatus::Skipped.as_str()).await
    }

    async fn reschedule(
        &self,
        tx: &mut Tx,
        id: Uuid,
        attempts: i32,
        next_attempt_at: DateTime<Utc>,
        last_error: &str,
    ) -> Result<bool, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET next_attempt_at = $3, last_error = $4 \
             WHERE id = $1 AND attempts = $2 AND status = 'pending'",
        )
        .bind(id)
        .bind(attempts)
        .bind(next_attempt_at)
        .bind(last_error)
        .execute(&mut *tx.conn())
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected() == 1)
    }

    async fn mark_failed(
        &self,
        tx: &mut Tx,
        id: Uuid,
        attempts: i32,
        last_error: &str,
    ) -> Result<bool, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET status = 'failed', last_error = $3 \
             WHERE id = $1 AND attempts = $2 AND status = 'pending'",
        )
        .bind(id)
        .bind(attempts)
        .bind(last_error)
        .execute(&mut *tx.conn())
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected() == 1)
    }

    async fn count_overdue(&self, tx: &mut Tx, overdue_after: Duration) -> Result<i64, UserError> {
        sqlx::query_scalar(
            "SELECT count(*) FROM email_notifications \
             WHERE status = 'pending' AND next_attempt_at < now() - make_interval(secs => $1)",
        )
        .bind(seconds(overdue_after))
        .fetch_one(&mut *tx.conn())
        .await
        .map_err(database_error)
    }

    async fn count_failed(&self, tx: &mut Tx) -> Result<i64, UserError> {
        sqlx::query_scalar("SELECT count(*) FROM email_notifications WHERE status = 'failed'")
            .fetch_one(&mut *tx.conn())
            .await
            .map_err(database_error)
    }
}
