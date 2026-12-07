use std::time::Duration;

use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SeatLockOutcome {
    Acquired,
    Taken,
}

#[derive(Debug, Error)]
#[error("seat lock unavailable: {0}")]
pub struct SeatLockError(pub String);

#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait SeatLock: Send + Sync {
    async fn acquire(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
        ttl: Duration,
    ) -> Result<SeatLockOutcome, SeatLockError>;

    async fn extend(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
        ttl: Duration,
    ) -> Result<(), SeatLockError>;

    async fn release(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
    ) -> Result<(), SeatLockError>;
}
