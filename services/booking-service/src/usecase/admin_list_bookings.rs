use std::sync::Arc;

use crate::domain::{Booking, BookingError, BookingFilter, Pagination};
use crate::platform::port::{BookingRepository, Transactor};

pub struct AdminListBookingsUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl AdminListBookingsUseCase {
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
        filter: BookingFilter,
        pagination: Pagination,
    ) -> Result<(Vec<Booking>, i64), BookingError> {
        let mut tx = self.transactor.begin_read_only().await?;
        let page = self
            .booking_repository
            .list_filtered(&mut tx, filter, pagination)
            .await?;
        tx.commit().await?;
        Ok(page)
    }
}
