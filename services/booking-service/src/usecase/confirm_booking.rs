use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingConfirmed, BookingError, DomainEvent};
use crate::platform::port::{BookingRepository, Transactor};

pub struct ConfirmBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl ConfirmBookingUseCase {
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
        let mut tx = self.transactor.begin().await?;

        let mut booking = self
            .booking_repository
            .find_for_update_by_user(&mut tx, booking_id, user_id)
            .await?;
        self.booking_repository
            .lock_event_closures_shared(&mut tx, booking.event_id)
            .await?;
        if self
            .booking_repository
            .is_event_closed(&mut tx, booking.event_id)
            .await?
        {
            return Err(BookingError::EventCancelled);
        }

        if booking.confirm(Utc::now())? {
            self.booking_repository
                .update_status(&mut tx, &booking)
                .await?;
            let confirmed = DomainEvent::BookingConfirmed(BookingConfirmed::new(
                booking.id,
                booking.user_id,
                booking.event_id,
                booking.seat_ids.clone(),
                booking.updated_at,
            ));
            self.booking_repository
                .write_outbox(&mut tx, &confirmed)
                .await?;
        }

        tx.commit().await?;
        Ok(booking)
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;
    use crate::domain::{BookingStatus, Discount};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    async fn confirm(stored: Booking) -> (Result<Booking, BookingError>, Journal) {
        confirm_on(stored, false).await
    }

    async fn confirm_on(
        stored: Booking,
        event_closed: bool,
    ) -> (Result<Booking, BookingError>, Journal) {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_lock_event_closures_shared()
            .returning(move |_, _| {
                j.note("lock_event_closures_shared");
                Ok(())
            });
        let (j, event) = (journal.clone(), stored.event_id);
        repo.expect_is_event_closed()
            .withf(move |_, id| *id == event)
            .returning(move |_, _| {
                j.note("is_event_closed");
                Ok(event_closed)
            });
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
            j.note(&format!("write_outbox {}", event.event_type()));
            Ok(())
        });

        let use_case = ConfirmBookingUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        (use_case.execute(owner, id).await, journal)
    }

    fn held(since: TimeDelta) -> Booking {
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking
            .hold(Utc::now() - since, TimeDelta::minutes(10))
            .unwrap();
        booking
    }

    #[tokio::test]
    async fn confirming_a_held_booking_publishes_once_and_a_repeat_publishes_nothing() {
        let (confirmed, journal) = confirm(held(TimeDelta::minutes(1))).await;
        let confirmed = confirmed.unwrap();

        assert_eq!(confirmed.status, BookingStatus::Confirmed);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed",
                "update_status",
                "write_outbox BookingConfirmed",
                "commit"
            ]
        );

        let (again, journal) = confirm(confirmed).await;
        assert_eq!(again.unwrap().status, BookingStatus::Confirmed);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed",
                "commit"
            ]
        );
    }

    #[tokio::test]
    async fn a_held_booking_of_a_closed_event_is_refused_under_its_row_lock_and_nothing_is_written()
    {
        let (outcome, journal) = confirm_on(held(TimeDelta::minutes(1)), true).await;

        assert!(matches!(outcome, Err(BookingError::EventCancelled)));
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed"
            ]
        );
    }

    #[tokio::test]
    async fn an_expired_hold_or_a_pending_discount_is_refused_before_anything_is_written() {
        let (outcome, journal) = confirm(held(TimeDelta::minutes(11))).await;

        assert!(matches!(outcome, Err(BookingError::HoldExpired)));
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed"
            ]
        );

        let mut awaiting = held(TimeDelta::minutes(1));
        awaiting.subtotal_minor = Some(1_000);
        awaiting
            .request_discount(Discount::request(20).unwrap(), Utc::now())
            .unwrap();

        let (outcome, journal) = confirm(awaiting).await;

        assert!(matches!(outcome, Err(BookingError::DiscountPending)));
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed"
            ]
        );
    }
}
