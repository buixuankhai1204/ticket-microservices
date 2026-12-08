use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::PgConnection;
use uuid::Uuid;

use crate::domain::{DomainEvent, Pagination, User, UserError};
use crate::platform::port::{Tx, UserRepository};

#[derive(Default)]
pub struct PostgresUserRepository;

impl PostgresUserRepository {
    pub fn new() -> Self {
        Self
    }
}

#[derive(sqlx::FromRow)]
struct UserRow {
    id: Uuid,
    email: String,
    password_hash: String,
    created_at: DateTime<Utc>,
}

impl From<UserRow> for User {
    fn from(row: UserRow) -> Self {
        User::from_persisted(row.id, row.email, row.password_hash, row.created_at)
    }
}

fn repo_err(e: sqlx::Error) -> UserError {
    UserError::Repository(e.to_string())
}

fn insert_user_err(e: sqlx::Error) -> UserError {
    let email_taken = e
        .as_database_error()
        .is_some_and(|db| db.is_unique_violation() && db.constraint() == Some("users_email_key"));
    if email_taken {
        UserError::EmailAlreadyExists
    } else {
        repo_err(e)
    }
}

#[async_trait]
impl UserRepository for PostgresUserRepository {
    async fn find_by_id(&self, tx: &mut Tx, id: Uuid) -> Result<User, UserError> {
        let conn = tx.conn();
        let row = sqlx::query_as::<_, UserRow>(
            "SELECT id, email, password_hash, created_at FROM users WHERE id = $1",
        )
        .bind(id)
        .fetch_optional(&mut *conn)
        .await
        .map_err(repo_err)?;

        row.map(User::from).ok_or(UserError::NotFound)
    }

    async fn find_by_email(&self, tx: &mut Tx, email: &str) -> Result<Option<User>, UserError> {
        let conn = tx.conn();
        let row = sqlx::query_as::<_, UserRow>(
            "SELECT id, email, password_hash, created_at FROM users \
             WHERE lower(btrim(email)) = lower(btrim($1)) \
             ORDER BY (email = $1) DESC, created_at LIMIT 1",
        )
        .bind(email)
        .fetch_optional(&mut *conn)
        .await
        .map_err(repo_err)?;

        Ok(row.map(User::from))
    }

    async fn list(
        &self,
        tx: &mut Tx,
        pagination: Pagination,
    ) -> Result<(Vec<User>, i64), UserError> {
        let conn = tx.conn();
        let total: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users")
            .fetch_one(&mut *conn)
            .await
            .map_err(repo_err)?;

        let rows = sqlx::query_as::<_, UserRow>(
            "SELECT id, email, password_hash, created_at FROM users \
             ORDER BY created_at DESC, id DESC LIMIT $1 OFFSET $2",
        )
        .bind(pagination.limit)
        .bind(pagination.offset)
        .fetch_all(&mut *conn)
        .await
        .map_err(repo_err)?;

        Ok((rows.into_iter().map(User::from).collect(), total))
    }

    async fn create(&self, tx: &mut Tx, user: &User) -> Result<(), UserError> {
        let conn = tx.conn();
        sqlx::query(
            "INSERT INTO users (id, email, password_hash, created_at) VALUES ($1, $2, $3, $4)",
        )
        .bind(user.id)
        .bind(&user.email)
        .bind(&user.password_hash)
        .bind(user.created_at)
        .execute(&mut *conn)
        .await
        .map_err(insert_user_err)?;

        for event in user.pending_events() {
            publish_through_outbox(&mut *conn, event).await?;
        }

        Ok(())
    }

    async fn record_login_attempt(
        &self,
        tx: &mut Tx,
        email: &str,
        now: DateTime<Utc>,
        window_start: DateTime<Utc>,
    ) -> Result<i32, UserError> {
        let conn = tx.conn();
        sqlx::query("DELETE FROM login_attempts WHERE window_started_at <= $1")
            .bind(window_start)
            .execute(&mut *conn)
            .await
            .map_err(repo_err)?;

        sqlx::query_scalar(
            "INSERT INTO login_attempts (email, attempts, window_started_at) VALUES ($1, 1, $2) \
             ON CONFLICT (email) DO UPDATE SET attempts = login_attempts.attempts + 1 \
             RETURNING attempts",
        )
        .bind(email)
        .bind(now)
        .fetch_one(&mut *conn)
        .await
        .map_err(repo_err)
    }

    async fn clear_login_attempts(&self, tx: &mut Tx, email: &str) -> Result<(), UserError> {
        sqlx::query("DELETE FROM login_attempts WHERE email = $1")
            .bind(email)
            .execute(tx.conn())
            .await
            .map_err(repo_err)?;

        Ok(())
    }

    async fn write_outbox(&self, tx: &mut Tx, event: &DomainEvent) -> Result<(), UserError> {
        publish_through_outbox(tx.conn(), event).await
    }
}

pub(super) async fn publish_through_outbox(
    conn: &mut PgConnection,
    event: &DomainEvent,
) -> Result<(), UserError> {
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
    .map_err(repo_err)?;

    sqlx::query("DELETE FROM outbox_events WHERE id = $1")
        .bind(event.event_id())
        .execute(&mut *conn)
        .await
        .map_err(repo_err)?;

    Ok(())
}
