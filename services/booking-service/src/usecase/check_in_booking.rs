use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingError};
use crate::platform::port::{BookingRepository, Transactor};

pub struct CheckInBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl CheckInBookingUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(
        &self,
        admin_id: Uuid,
        booking_id: Uuid,
        event_id: Uuid,
    ) -> Result<Booking, BookingError> {
        let now = Utc::now();
        let mut tx = self.transactor.begin().await?;

        let mut booking = self
            .booking_repository
            .find_for_update(&mut tx, booking_id)
            .await?;
        booking.check_in(event_id, admin_id, now)?;
        self.booking_repository
            .update_check_in(&mut tx, &booking)
            .await?;

        tx.commit().await?;
        Ok(booking)
    }
}
