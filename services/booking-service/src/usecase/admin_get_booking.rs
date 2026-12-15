use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{Booking, BookingError};
use crate::platform::port::{BookingRepository, Transactor};

pub struct AdminGetBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl AdminGetBookingUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, id: Uuid) -> Result<Booking, BookingError> {
        let mut tx = self.transactor.begin_read_only().await?;
        let booking = self.booking_repository.find_by_id(&mut tx, id).await?;
        tx.commit().await?;
        Ok(booking)
    }
}
