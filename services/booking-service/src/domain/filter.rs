use uuid::Uuid;

use super::entities::BookingStatus;
use super::errors::BookingError;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct BookingFilter {
    pub event_id: Option<Uuid>,
    pub user_id: Option<Uuid>,
    pub status: Option<BookingStatus>,
    pub checked_in: Option<bool>,
}

impl BookingFilter {
    pub fn status_from(raw: Option<&str>) -> Result<Option<BookingStatus>, BookingError> {
        raw.map(|raw| {
            BookingStatus::parse(raw)
                .map_err(|_| BookingError::InvalidStatusFilter(raw.to_string()))
        })
        .transpose()
    }
}
