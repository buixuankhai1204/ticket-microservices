use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::domain::{Membership, Pagination, StarTransaction, StarTransactionKind, UserError};
use crate::platform::port::{database_error, MembershipRepository, Tx};

#[derive(Default)]
pub struct PostgresMembershipRepository;

impl PostgresMembershipRepository {
    pub fn new() -> Self {
        Self
    }
}

#[derive(sqlx::FromRow)]
struct StarTransactionRow {
    id: Uuid,
    user_id: Uuid,
    booking_id: Uuid,
    ticketed_event_id: Option<Uuid>,
    kind: String,
    stars: i64,
    created_at: DateTime<Utc>,
}

impl TryFrom<StarTransactionRow> for StarTransaction {
    type Error = UserError;

    fn try_from(row: StarTransactionRow) -> Result<Self, UserError> {
        let kind = StarTransactionKind::parse(&row.kind).ok_or_else(|| {
            UserError::repository(format!("unknown star transaction kind: {}", row.kind))
        })?;
        Ok(StarTransaction {
            id: row.id,
            user_id: row.user_id,
            booking_id: row.booking_id,
            ticketed_event_id: row.ticketed_event_id,
            kind,
            stars: row.stars,
            created_at: row.created_at,
        })
    }
}

#[async_trait]
impl MembershipRepository for PostgresMembershipRepository {
    async fn find_member(
        &self,
        tx: &mut Tx,
        user_id: Uuid,
    ) -> Result<Option<Membership>, UserError> {
        let row: Option<(i64, i64)> =
            sqlx::query_as("SELECT balance, qualifying_stars FROM memberships WHERE user_id = $1")
                .bind(user_id)
                .fetch_optional(tx.conn())
                .await
                .map_err(database_error)?;

        Ok(row.map(|(balance, qualifying_stars)| Membership {
            user_id,
            balance,
            qualifying_stars,
        }))
    }

    async fn list_transactions(
        &self,
        tx: &mut Tx,
        user_id: Uuid,
        pagination: Pagination,
    ) -> Result<(Vec<StarTransaction>, i64), UserError> {
        let conn = tx.conn();
        let total: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM star_transactions WHERE user_id = $1")
                .bind(user_id)
                .fetch_one(&mut *conn)
                .await
                .map_err(database_error)?;

        let rows = sqlx::query_as::<_, StarTransactionRow>(
            "SELECT id, user_id, booking_id, ticketed_event_id, kind, stars, created_at \
             FROM star_transactions WHERE user_id = $1 \
             ORDER BY created_at DESC, id LIMIT $2 OFFSET $3",
        )
        .bind(user_id)
        .bind(pagination.limit)
        .bind(pagination.offset)
        .fetch_all(&mut *conn)
        .await
        .map_err(database_error)?;

        let transactions = rows
            .into_iter()
            .map(StarTransaction::try_from)
            .collect::<Result<Vec<_>, _>>()?;

        Ok((transactions, total))
    }
}
