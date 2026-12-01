use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingCancelled, BookingError, DomainEvent, REASON_USER_CANCELLED};
use crate::platform::port::{BookingRepository, Transactor};

pub struct CancelOwnBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl CancelOwnBookingUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, user_id: Uuid, booking_id: Uuid) -> Result<Booking, BookingError> {
        let now = Utc::now();
        let mut tx = self.transactor.begin().await?;

        let mut booking = self
            .booking_repository
            .find_for_update_by_user(&mut tx, booking_id, user_id)
            .await?;

        if booking.cancel_by_owner(now) {
            self.booking_repository
                .update_status(&mut tx, &booking)
                .await?;
            let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
                booking.id,
                booking.user_id,
                booking.event_id,
                booking.seat_ids.clone(),
                REASON_USER_CANCELLED.to_string(),
                now,
            ));
            self.booking_repository
                .write_outbox(&mut tx, &cancelled)
                .await?;
        }

        tx.commit().await?;
        Ok(booking)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::BookingStatus;
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    async fn cancel(stored: Booking) -> (Booking, Journal) {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        let (owner, id) = (stored.user_id, stored.id);
        repo.expect_find_for_update_by_user()
            .returning(move |_, booking_id, user_id| {
                j.note("find_for_update_by_user");
                assert_eq!((booking_id, user_id), (id, owner));
                Ok(stored.clone())
            });
        let j = journal.clone();
        repo.expect_update_status().returning(move |_, _| {
            j.note("update_status");
            Ok(())
        });
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, event| {
            let DomainEvent::BookingCancelled(event) = event else {
                panic!("unexpected event {event:?}");
            };
            j.note(&format!("write_outbox {}", event.reason));
            Ok(())
        });

        let use_case = CancelOwnBookingUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        let booking = use_case.execute(owner, id).await.unwrap();
        (booking, journal)
    }

    #[tokio::test]
    async fn cancelling_a_confirmed_booking_publishes_once_and_a_repeat_publishes_nothing() {
        let mut stored =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        let now = Utc::now();
        stored.hold(now, chrono::TimeDelta::minutes(10)).unwrap();
        stored.confirm(now).unwrap();

        let (cancelled, journal) = cancel(stored).await;

        assert_eq!(cancelled.status, BookingStatus::Cancelled);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "update_status",
                "write_outbox user_cancelled",
                "commit"
            ]
        );

        let (again, journal) = cancel(cancelled).await;
        assert_eq!(again.status, BookingStatus::Cancelled);
        assert_eq!(
            journal.steps(),
            ["begin", "find_for_update_by_user", "commit"]
        );
    }
}
