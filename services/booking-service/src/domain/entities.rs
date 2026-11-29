use chrono::{DateTime, Utc};
use uuid::Uuid;

use super::errors::BookingError;
use super::events::REASON_USER_CANCELLED;

pub const MAX_SEATS_PER_USER_PER_EVENT: usize = 10;
pub const MAX_SEATS_PER_BOOKING: usize = MAX_SEATS_PER_USER_PER_EVENT;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BookingStatus {
    Pending,
    Confirmed,
    Cancelled,
}

impl BookingStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            BookingStatus::Pending => "pending",
            BookingStatus::Confirmed => "confirmed",
            BookingStatus::Cancelled => "cancelled",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, BookingError> {
        match raw {
            "pending" => Ok(BookingStatus::Pending),
            "confirmed" => Ok(BookingStatus::Confirmed),
            "cancelled" => Ok(BookingStatus::Cancelled),
            other => Err(BookingError::InvalidStatus(other.to_string())),
        }
    }
}

#[derive(Debug, Clone)]
pub struct Booking {
    pub id: Uuid,
    pub user_id: Uuid,
    pub event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub status: BookingStatus,
    pub failure_reason: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Booking {
    pub fn request(
        user_id: Uuid,
        event_id: Uuid,
        seat_ids: Vec<Uuid>,
    ) -> Result<Self, BookingError> {
        if seat_ids.is_empty() {
            return Err(BookingError::NoSeats);
        }
        if seat_ids.len() > MAX_SEATS_PER_BOOKING {
            return Err(BookingError::TooManySeats(MAX_SEATS_PER_BOOKING));
        }
        let mut deduped = seat_ids.clone();
        deduped.sort();
        deduped.dedup();
        if deduped.len() != seat_ids.len() {
            return Err(BookingError::DuplicateSeats);
        }

        let now = Utc::now();
        Ok(Self {
            id: Uuid::new_v4(),
            user_id,
            event_id,
            seat_ids,
            status: BookingStatus::Pending,
            failure_reason: None,
            created_at: now,
            updated_at: now,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn from_persisted(
        id: Uuid,
        user_id: Uuid,
        event_id: Uuid,
        seat_ids: Vec<Uuid>,
        status: BookingStatus,
        failure_reason: Option<String>,
        created_at: DateTime<Utc>,
        updated_at: DateTime<Utc>,
    ) -> Self {
        Self {
            id,
            user_id,
            event_id,
            seat_ids,
            status,
            failure_reason,
            created_at,
            updated_at,
        }
    }

    pub fn confirm(&mut self) -> Result<(), BookingError> {
        match self.status {
            BookingStatus::Pending => {
                self.status = BookingStatus::Confirmed;
                self.updated_at = Utc::now();
                Ok(())
            }
            BookingStatus::Confirmed => Ok(()),
            BookingStatus::Cancelled => Err(BookingError::AlreadyTerminal),
        }
    }

    pub fn ensure_within_seat_limit(&self, seats_already_held: i64) -> Result<(), BookingError> {
        let total = seats_already_held.saturating_add(self.seat_ids.len() as i64);
        if total > MAX_SEATS_PER_USER_PER_EVENT as i64 {
            return Err(BookingError::SeatLimitReached {
                limit: MAX_SEATS_PER_USER_PER_EVENT,
                held: seats_already_held,
            });
        }
        Ok(())
    }

    pub fn cancel_by_owner(&mut self, now: DateTime<Utc>) -> bool {
        if self.status == BookingStatus::Cancelled {
            return false;
        }
        self.status = BookingStatus::Cancelled;
        self.failure_reason = Some(REASON_USER_CANCELLED.to_string());
        self.updated_at = now;
        true
    }

    pub fn cancel(&mut self, reason: impl Into<String>) -> Result<(), BookingError> {
        match self.status {
            BookingStatus::Pending => {
                self.status = BookingStatus::Cancelled;
                self.failure_reason = Some(reason.into());
                self.updated_at = Utc::now();
                Ok(())
            }
            BookingStatus::Cancelled => Ok(()),
            BookingStatus::Confirmed => Err(BookingError::AlreadyTerminal),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seats(n: usize) -> Vec<Uuid> {
        (0..n).map(|_| Uuid::new_v4()).collect()
    }

    fn pending() -> Booking {
        Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(1)).unwrap()
    }

    #[test]
    fn request_rejects_duplicate_seats_and_enforces_the_cap_boundary() {
        let dup = Uuid::new_v4();
        let err = Booking::request(
            Uuid::new_v4(),
            Uuid::new_v4(),
            vec![dup, Uuid::new_v4(), dup],
        )
        .unwrap_err();
        assert!(matches!(err, BookingError::DuplicateSeats));

        assert!(
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(MAX_SEATS_PER_BOOKING)).is_ok()
        );
        let err = Booking::request(
            Uuid::new_v4(),
            Uuid::new_v4(),
            seats(MAX_SEATS_PER_BOOKING + 1),
        )
        .unwrap_err();
        assert!(matches!(err, BookingError::TooManySeats(n) if n == MAX_SEATS_PER_BOOKING));
    }

    #[test]
    fn confirm_is_idempotent_and_refuses_a_cancelled_booking() {
        let mut booking = pending();
        booking.confirm().unwrap();
        booking.confirm().unwrap();
        assert_eq!(booking.status, BookingStatus::Confirmed);

        let mut cancelled = pending();
        cancelled.cancel("seat_unavailable").unwrap();
        assert!(matches!(
            cancelled.confirm().unwrap_err(),
            BookingError::AlreadyTerminal
        ));
    }

    #[test]
    fn cancel_is_idempotent_keeps_the_first_reason_and_refuses_a_confirmed_booking() {
        let mut booking = pending();
        booking.cancel("seat_unavailable").unwrap();
        booking.cancel("reservation_timeout").unwrap();
        assert_eq!(booking.status, BookingStatus::Cancelled);
        assert_eq!(booking.failure_reason.as_deref(), Some("seat_unavailable"));

        let mut confirmed = pending();
        confirmed.confirm().unwrap();
        assert!(matches!(
            confirmed.cancel("too_late").unwrap_err(),
            BookingError::AlreadyTerminal
        ));
    }

    #[test]
    fn the_seat_limit_counts_what_the_user_already_holds() {
        let booking = Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(3)).unwrap();

        assert!(booking.ensure_within_seat_limit(0).is_ok());
        assert!(booking.ensure_within_seat_limit(7).is_ok());
        assert!(matches!(
            booking.ensure_within_seat_limit(8),
            Err(BookingError::SeatLimitReached { limit: 10, held: 8 })
        ));
    }

    #[test]
    fn an_owner_can_cancel_a_pending_or_confirmed_booking_but_a_cancelled_one_keeps_its_reason() {
        for confirmed in [false, true] {
            let mut booking = pending();
            if confirmed {
                booking.confirm().unwrap();
            }

            assert!(booking.cancel_by_owner(Utc::now()));
            assert_eq!(booking.status, BookingStatus::Cancelled);
            assert_eq!(booking.failure_reason.as_deref(), Some("user_cancelled"));
        }

        let mut failed = pending();
        failed.cancel("seat_unavailable").unwrap();
        assert!(!failed.cancel_by_owner(Utc::now()));
        assert_eq!(failed.failure_reason.as_deref(), Some("seat_unavailable"));
    }
}
