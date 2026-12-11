use async_trait::async_trait;
use chrono::{DateTime, Duration, Utc};
use uuid::Uuid;

use crate::domain::{ClaimedEmail, EmailKind, EmailStatus, UserError};
use crate::platform::port::{database_error, EmailNotificationRepository, Tx};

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

fn seconds(duration: Duration) -> f64 {
    duration.num_milliseconds() as f64 / 1000.0
}

async fn finish_while_pending(tx: &mut Tx, status: &str, id: Uuid) -> Result<bool, UserError> {
    let result = sqlx::query(
        "UPDATE email_notifications \
         SET status = $2, sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE sent_at END \
         WHERE id = $1 AND status = 'pending'",
    )
    .bind(id)
    .bind(status)
    .execute(&mut *tx.conn())
    .await
    .map_err(database_error)?;
    Ok(result.rows_affected() == 1)
}

#[async_trait]
impl EmailNotificationRepository for PostgresEmailNotificationRepository {
    async fn claim_due(
        &self,
        tx: &mut Tx,
        max_attempts: i32,
        batch: i64,
        lease: Duration,
    ) -> Result<Vec<ClaimedEmail>, UserError> {
        let conn = tx.conn();
        sqlx::query(
            "UPDATE email_notifications \
             SET status = 'failed', last_error = 'attempts_exhausted' \
             WHERE status = 'pending' AND next_attempt_at <= now() AND attempts >= $1",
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
                 WHERE e.status = 'pending' AND e.next_attempt_at <= now() \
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
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;

        rows.into_iter().map(ClaimedEmail::try_from).collect()
    }

    async fn mark_sent(&self, tx: &mut Tx, id: Uuid) -> Result<bool, UserError> {
        finish_while_pending(tx, EmailStatus::Sent.as_str(), id).await
    }

    async fn mark_skipped(&self, tx: &mut Tx, id: Uuid) -> Result<bool, UserError> {
        finish_while_pending(tx, EmailStatus::Skipped.as_str(), id).await
    }

    async fn reschedule(
        &self,
        tx: &mut Tx,
        id: Uuid,
        next_attempt_at: DateTime<Utc>,
        last_error: &str,
    ) -> Result<bool, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET next_attempt_at = $2, last_error = $3 \
             WHERE id = $1 AND status = 'pending'",
        )
        .bind(id)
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
        last_error: &str,
    ) -> Result<bool, UserError> {
        let result = sqlx::query(
            "UPDATE email_notifications SET status = 'failed', last_error = $2 \
             WHERE id = $1 AND status = 'pending'",
        )
        .bind(id)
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
