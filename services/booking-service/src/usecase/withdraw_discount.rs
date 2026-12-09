use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingError, DomainEvent, StarRedemptionWithdrawn};
use crate::platform::port::{BookingRepository, Transactor};

pub struct WithdrawDiscountUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl WithdrawDiscountUseCase {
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

        let had_discount = booking.discount.is_some();
        let withdrawn = booking.withdraw_discount()?;
        if had_discount {
            self.booking_repository
                .update_pricing(&mut tx, &booking)
                .await?;
        }
        if let Some(request_id) = withdrawn {
            let event = DomainEvent::StarRedemptionWithdrawn(StarRedemptionWithdrawn::new(
                booking.id,
                booking.user_id,
                request_id,
                now,
            ));
            self.booking_repository
                .write_outbox(&mut tx, &event)
                .await?;
        }

        tx.commit().await?;
        Ok(booking)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use chrono::TimeDelta;

    use super::*;
    use crate::domain::Discount;
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn held_with(discount: Option<&str>) -> (Booking, Option<Uuid>) {
        let now = Utc::now();
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.subtotal_minor = Some(1_000);
        let Some(status) = discount else {
            return (booking, None);
        };
        let requested = Discount::request(20).unwrap();
        let request_id = requested.request_id;
        booking.request_discount(requested, now).unwrap();
        match status {
            "applied" => assert!(booking.apply_discount(request_id, 10).unwrap()),
            "rejected" => assert!(booking.reject_discount(request_id, "tier_limit")),
            _ => {}
        }
        (booking, Some(request_id))
    }

    async fn withdraw(
        stored: Booking,
    ) -> (Result<Booking, BookingError>, Journal, Vec<DomainEvent>) {
        let journal = Journal::default();
        let events = Arc::new(Mutex::new(Vec::new()));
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
        repo.expect_update_pricing().returning(move |_, booking| {
            assert!(booking.discount.is_none());
            j.note("update_pricing");
            Ok(())
        });
        let j = journal.clone();
        let sink = Arc::clone(&events);
        repo.expect_write_outbox().returning(move |_, event| {
            j.note(&format!("write_outbox {}", event.event_type()));
            sink.lock().unwrap().push(event.clone());
            Ok(())
        });

        let use_case = WithdrawDiscountUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        let outcome = use_case.execute(owner, id).await;
        let events = events.lock().unwrap().clone();
        (outcome, journal, events)
    }

    #[tokio::test]
    async fn only_a_pending_or_applied_discount_publishes_a_withdrawal() {
        for status in ["pending", "applied"] {
            let (stored, request_id) = held_with(Some(status));
            let (outcome, journal, events) = withdraw(stored).await;

            assert!(outcome.unwrap().discount.is_none(), "{status}");
            assert_eq!(
                journal.steps(),
                [
                    "begin",
                    "find_for_update_by_user",
                    "update_pricing",
                    "write_outbox StarRedemptionWithdrawn",
                    "commit"
                ],
                "{status}"
            );
            let [DomainEvent::StarRedemptionWithdrawn(event)] = events.as_slice() else {
                panic!("expected one StarRedemptionWithdrawn, got {events:?}");
            };
            assert_eq!(Some(event.request_id), request_id);
        }

        let (rejected, _) = held_with(Some("rejected"));
        let (outcome, journal, events) = withdraw(rejected).await;
        assert!(outcome.unwrap().discount.is_none());
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "update_pricing",
                "commit"
            ]
        );
        assert!(events.is_empty());

        let (bare, _) = held_with(None);
        let (outcome, journal, events) = withdraw(bare).await;
        assert!(outcome.unwrap().discount.is_none());
        assert_eq!(
            journal.steps(),
            ["begin", "find_for_update_by_user", "commit"]
        );
        assert!(events.is_empty());
    }

    #[tokio::test]
    async fn a_booking_that_is_not_held_is_refused_before_anything_is_written() {
        let (mut stored, _) = held_with(Some("pending"));
        stored.cancel_by_owner(Utc::now());

        let (outcome, journal, events) = withdraw(stored).await;

        assert!(matches!(outcome, Err(BookingError::NotHeld)));
        assert_eq!(journal.steps(), ["begin", "find_for_update_by_user"]);
        assert!(events.is_empty());
    }
}
