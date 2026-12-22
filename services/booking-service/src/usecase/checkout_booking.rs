use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingError, BookingPaymentRequested, DomainEvent};
use crate::platform::port::{BookingRepository, Transactor};

pub struct CheckoutBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
    currency: String,
}

impl CheckoutBookingUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
        currency: String,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
            currency,
        }
    }

    pub async fn execute(&self, user_id: Uuid, booking_id: Uuid) -> Result<Booking, BookingError> {
        let now = Utc::now();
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

        let Some(amount_minor) = booking.checkout(now)? else {
            tx.commit().await?;
            return Ok(booking);
        };
        let Some(hold_expires_at) = booking.hold_expires_at else {
            return Err(BookingError::HoldExpired);
        };
        self.booking_repository
            .update_payment_requested(&mut tx, &booking)
            .await?;
        let requested = DomainEvent::BookingPaymentRequested(BookingPaymentRequested::new(
            booking.id,
            booking.user_id,
            booking.event_id,
            amount_minor,
            self.currency.clone(),
            hold_expires_at,
            now,
        ));
        self.booking_repository
            .write_outbox(&mut tx, &requested)
            .await?;

        tx.commit().await?;
        Ok(booking)
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;
    use crate::domain::{BookingStatus, Discount, DiscountStatus};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    async fn checkout_on(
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
        let j = journal.clone();
        repo.expect_is_event_closed().returning(move |_, _| {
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
        repo.expect_update_payment_requested()
            .returning(move |_, booking| {
                assert!(booking.payment_requested_at.is_some());
                j.note("update_payment_requested");
                Ok(())
            });
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, event| {
            j.note(&format!("write_outbox {}", event.event_type()));
            let payload = event.payload();
            assert_eq!(payload["amount_minor"], 800);
            assert_eq!(payload["currency"], "VND");
            Ok(())
        });

        let use_case = CheckoutBookingUseCase::new(
            Arc::new(transactor(&journal)),
            Arc::new(repo),
            "VND".to_string(),
        );
        (use_case.execute(owner, id).await, journal)
    }

    fn priced_hold(since: TimeDelta) -> Booking {
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking
            .hold(Utc::now() - since, TimeDelta::minutes(10))
            .unwrap();
        booking.subtotal_minor = Some(1_000);
        booking
    }

    #[tokio::test]
    async fn checkout_marks_the_booking_and_writes_one_event_in_one_transaction() {
        let mut stored = priced_hold(TimeDelta::minutes(1));
        stored.discount = Some(Discount {
            request_id: Uuid::new_v4(),
            status: DiscountStatus::Applied,
            stars: 10,
            percent: Some(20),
            discount_minor: Some(200),
            reason: None,
        });

        let (outcome, journal) = checkout_on(stored, false).await;

        let booking = outcome.unwrap();
        assert_eq!(booking.status, BookingStatus::Held);
        assert!(booking.payment_requested_at.is_some());
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "lock_event_closures_shared",
                "is_event_closed",
                "update_payment_requested",
                "write_outbox BookingPaymentRequested",
                "commit"
            ]
        );
    }

    #[tokio::test]
    async fn a_repeated_checkout_commits_without_writing_or_publishing_again() {
        let mut stored = priced_hold(TimeDelta::minutes(1));
        stored.payment_requested_at = Some(Utc::now());

        let (outcome, journal) = checkout_on(stored, false).await;

        assert!(outcome.is_ok());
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
    async fn a_refused_checkout_writes_nothing_and_never_commits() {
        let (outcome, journal) = checkout_on(priced_hold(TimeDelta::minutes(11)), false).await;
        assert!(matches!(outcome, Err(BookingError::HoldExpired)));
        assert_eq!(journal.steps().last().unwrap(), "is_event_closed");

        let (outcome, journal) = checkout_on(priced_hold(TimeDelta::minutes(1)), true).await;
        assert!(matches!(outcome, Err(BookingError::EventCancelled)));
        assert_eq!(journal.steps().last().unwrap(), "is_event_closed");
    }
}
