use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{BookingError, BookingSummary};
use crate::platform::port::{BookingRepository, Transactor};

pub struct SummarizeEventBookingsUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl SummarizeEventBookingsUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, event_id: Uuid) -> Result<BookingSummary, BookingError> {
        let mut tx = self.transactor.begin_read_only().await?;
        let tallies = self
            .booking_repository
            .tally_for_event(&mut tx, event_id)
            .await?;
        tx.commit().await?;
        Ok(BookingSummary::from_tallies(&tallies))
    }
}
