use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{
    Booking, BookingCancelled, BookingError, CancelNote, DomainEvent, REASON_ADMIN_CANCELLED,
};
use crate::platform::port::{BookingRepository, Transactor};

pub struct CancelBookingByAdminUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl CancelBookingByAdminUseCase {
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
        note: &str,
    ) -> Result<Booking, BookingError> {
        let note = CancelNote::parse(note)?;
        let now = Utc::now();
        let mut tx = self.transactor.begin().await?;

        let mut booking = self
            .booking_repository
            .find_for_update(&mut tx, booking_id)
            .await?;
        booking.cancel_by_admin(admin_id, note, now)?;
        self.booking_repository
            .update_admin_cancel(&mut tx, &booking)
            .await?;
        let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
            booking.id,
            booking.user_id,
            booking.event_id,
            booking.seat_ids.clone(),
            REASON_ADMIN_CANCELLED.to_string(),
            now,
        ));
        self.booking_repository
            .write_outbox(&mut tx, &cancelled)
            .await?;

        tx.commit().await?;
        Ok(booking)
    }
}
