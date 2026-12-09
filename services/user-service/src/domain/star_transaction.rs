use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StarTransactionKind {
    Earned,
    Revoked,
    Redeemed,
    Refunded,
}

impl StarTransactionKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            StarTransactionKind::Earned => "earned",
            StarTransactionKind::Revoked => "revoked",
            StarTransactionKind::Redeemed => "redeemed",
            StarTransactionKind::Refunded => "refunded",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [
            StarTransactionKind::Earned,
            StarTransactionKind::Revoked,
            StarTransactionKind::Redeemed,
            StarTransactionKind::Refunded,
        ]
        .into_iter()
        .find(|kind| kind.as_str() == value)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StarTransaction {
    pub id: Uuid,
    pub user_id: Uuid,
    pub booking_id: Uuid,
    pub ticketed_event_id: Option<Uuid>,
    pub kind: StarTransactionKind,
    pub stars: i64,
    pub created_at: DateTime<Utc>,
}

impl StarTransaction {
    pub fn new(
        user_id: Uuid,
        booking_id: Uuid,
        ticketed_event_id: Option<Uuid>,
        kind: StarTransactionKind,
        stars: i64,
        now: DateTime<Utc>,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            user_id,
            booking_id,
            ticketed_event_id,
            kind,
            stars,
            created_at: now,
        }
    }
}
