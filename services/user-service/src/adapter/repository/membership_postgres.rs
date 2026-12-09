use async_trait::async_trait;
use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::domain::{
    Membership, MembershipBooking, MembershipBookingStatus, Pagination, StarTransaction,
    StarTransactionKind, UserError,
};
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

    async fn claim_event(&self, tx: &mut Tx, event_id: Uuid) -> Result<bool, UserError> {
        let result = sqlx::query(
            "INSERT INTO processed_events (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING",
        )
        .bind(event_id)
        .execute(tx.conn())
        .await
        .map_err(database_error)?;
        Ok(result.rows_affected() == 1)
    }

    async fn lock_member(&self, tx: &mut Tx, user_id: Uuid) -> Result<Membership, UserError> {
        let conn = tx.conn();
        sqlx::query(
            "INSERT INTO memberships (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING",
        )
        .bind(user_id)
        .execute(&mut *conn)
        .await
        .map_err(database_error)?;

        let (balance, qualifying_stars): (i64, i64) = sqlx::query_as(
            "SELECT balance, qualifying_stars FROM memberships WHERE user_id = $1 FOR UPDATE",
        )
        .bind(user_id)
        .fetch_one(&mut *conn)
        .await
        .map_err(database_error)?;

        Ok(Membership {
            user_id,
            balance,
            qualifying_stars,
        })
    }

    async fn save_member(&self, tx: &mut Tx, member: &Membership) -> Result<(), UserError> {
        sqlx::query(
            "UPDATE memberships SET balance = $2, qualifying_stars = $3, updated_at = now() \
             WHERE user_id = $1",
        )
        .bind(member.user_id)
        .bind(member.balance)
        .bind(member.qualifying_stars)
        .execute(tx.conn())
        .await
        .map_err(database_error)?;
        Ok(())
    }

    async fn find_booking(
        &self,
        tx: &mut Tx,
        booking_id: Uuid,
    ) -> Result<Option<MembershipBooking>, UserError> {
        let row: Option<(Uuid, Uuid, String)> = sqlx::query_as(
            "SELECT user_id, ticketed_event_id, status FROM membership_bookings \
             WHERE booking_id = $1",
        )
        .bind(booking_id)
        .fetch_optional(tx.conn())
        .await
        .map_err(database_error)?;

        row.map(|(user_id, ticketed_event_id, status)| {
            let status = MembershipBookingStatus::parse(&status).ok_or_else(|| {
                UserError::repository(format!("unknown membership booking status: {status}"))
            })?;
            Ok(MembershipBooking {
                booking_id,
                user_id,
                ticketed_event_id,
                status,
            })
        })
        .transpose()
    }

    async fn save_booking(
        &self,
        tx: &mut Tx,
        booking: &MembershipBooking,
    ) -> Result<(), UserError> {
        sqlx::query(
            "INSERT INTO membership_bookings (booking_id, user_id, ticketed_event_id, status) \
             VALUES ($1, $2, $3, $4) \
             ON CONFLICT (booking_id) DO UPDATE SET status = EXCLUDED.status",
        )
        .bind(booking.booking_id)
        .bind(booking.user_id)
        .bind(booking.ticketed_event_id)
        .bind(booking.status.as_str())
        .execute(tx.conn())
        .await
        .map_err(database_error)?;
        Ok(())
    }

    async fn has_confirmed_booking(
        &self,
        tx: &mut Tx,
        user_id: Uuid,
        ticketed_event_id: Uuid,
    ) -> Result<bool, UserError> {
        sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM membership_bookings \
             WHERE user_id = $1 AND ticketed_event_id = $2 AND status = 'confirmed')",
        )
        .bind(user_id)
        .bind(ticketed_event_id)
        .fetch_one(tx.conn())
        .await
        .map_err(database_error)
    }

    async fn record_transaction(
        &self,
        tx: &mut Tx,
        transaction: &StarTransaction,
    ) -> Result<(), UserError> {
        sqlx::query(
            "INSERT INTO star_transactions \
             (id, user_id, booking_id, ticketed_event_id, kind, stars, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7)",
        )
        .bind(transaction.id)
        .bind(transaction.user_id)
        .bind(transaction.booking_id)
        .bind(transaction.ticketed_event_id)
        .bind(transaction.kind.as_str())
        .bind(transaction.stars)
        .bind(transaction.created_at)
        .execute(tx.conn())
        .await
        .map_err(database_error)?;
        Ok(())
    }
}
