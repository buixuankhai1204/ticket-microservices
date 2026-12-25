use std::sync::Arc;

use chrono::Utc;

use crate::domain::{BookingConfirmed, BookingError, DomainEvent, PaymentSucceeded};
use crate::platform::port::{BookingRepository, Transactor};

pub struct ConfirmFromPaymentUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl ConfirmFromPaymentUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, ev: &PaymentSucceeded) -> Result<bool, BookingError> {
        let now = Utc::now();
        let mut tx = self.transactor.begin().await?;

        if self
            .booking_repository
            .mark_processed(&mut tx, ev.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(true);
        }

        let mut booking = match self
            .booking_repository
            .find_for_update(&mut tx, ev.booking_id)
            .await
        {
            Ok(booking) => booking,
            Err(BookingError::NotFound) => {
                tx.commit().await?;
                return Ok(false);
            }
            Err(e) => return Err(e),
        };
        self.booking_repository
            .lock_event_closures_shared(&mut tx, booking.event_id)
            .await?;
        let closed = self
            .booking_repository
            .is_event_closed(&mut tx, booking.event_id)
            .await?;

        if !closed {
            match booking.confirm(now) {
                Ok(true) => {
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
                Ok(false)
                | Err(
                    BookingError::HoldExpired
                    | BookingError::DiscountPending
                    | BookingError::NotAwaitingConfirmation
                    | BookingError::AlreadyTerminal,
                ) => {}
                Err(e) => return Err(e),
            }
        }

        tx.commit().await?;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use chrono::{DateTime, TimeDelta};
    use uuid::Uuid;

    use super::*;
    use crate::domain::{Booking, BookingStatus};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn payment_for(booking: &Booking) -> PaymentSucceeded {
        PaymentSucceeded {
            event_id: Uuid::new_v4(),
            payment_id: Uuid::new_v4(),
            booking_id: booking.id,
            user_id: booking.user_id,
            amount_minor: 1_000,
            currency: "VND".to_string(),
            method: "vnpay".to_string(),
            occurred_at: DateTime::UNIX_EPOCH,
        }
    }

    fn held(since: TimeDelta) -> Booking {
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking
            .hold(Utc::now() - since, TimeDelta::minutes(10))
            .unwrap();
        booking
    }

    async fn deliver(
        stored: Option<Booking>,
        duplicate: bool,
        event_closed: bool,
        ev: &PaymentSucceeded,
    ) -> (Result<bool, BookingError>, Journal) {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_mark_processed().returning(move |_, _| {
            j.note("mark_processed");
            Ok(duplicate)
        });
        let j = journal.clone();
        repo.expect_find_for_update().returning(move |_, _| {
            j.note("find_for_update");
            stored.clone().ok_or(BookingError::NotFound)
        });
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
        repo.expect_update_status().returning(move |_, _| {
            j.note("update_status");
            Ok(())
        });
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, event| {
            j.note(&format!("write_outbox {}", event.event_type()));
            Ok(())
        });
        let use_case =
            ConfirmFromPaymentUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        (use_case.execute(ev).await, journal)
    }

    #[tokio::test]
    async fn a_held_booking_is_confirmed_with_one_outbox_row_in_the_same_transaction() {
        let booking = held(TimeDelta::minutes(1));
        let ev = payment_for(&booking);
        let (outcome, journal) = deliver(Some(booking), false, false, &ev).await;

        assert!(!outcome.unwrap());
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "mark_processed",
                "find_for_update",
                "lock_event_closures_shared",
                "is_event_closed",
                "update_status",
                "write_outbox BookingConfirmed",
                "commit"
            ]
        );
    }

    #[tokio::test]
    async fn the_amount_in_the_event_is_trusted_because_payment_service_verified_it() {
        let mut booking = held(TimeDelta::minutes(1));
        booking.subtotal_minor = Some(5_000);
        let mut ev = payment_for(&booking);
        ev.amount_minor = 1;
        let (outcome, journal) = deliver(Some(booking), false, false, &ev).await;

        assert!(!outcome.unwrap());
        assert!(journal
            .steps()
            .contains(&"write_outbox BookingConfirmed".to_string()));
    }

    #[tokio::test]
    async fn a_duplicate_event_commits_and_changes_nothing() {
        let booking = held(TimeDelta::minutes(1));
        let ev = payment_for(&booking);
        let (outcome, journal) = deliver(Some(booking), true, false, &ev).await;

        assert!(outcome.unwrap());
        assert_eq!(journal.steps(), ["begin", "mark_processed", "commit"]);
    }

    #[tokio::test]
    async fn a_booking_that_cannot_be_confirmed_any_more_is_a_committed_no_op() {
        let mut cancelled = held(TimeDelta::minutes(1));
        cancelled.status = BookingStatus::Cancelled;
        let mut pending = held(TimeDelta::minutes(1));
        pending.status = BookingStatus::Pending;
        let mut awaiting = held(TimeDelta::minutes(1));
        awaiting.subtotal_minor = Some(1_000);
        awaiting
            .request_discount(crate::domain::Discount::request(20).unwrap(), Utc::now())
            .unwrap();

        for (stored, closed) in [
            (held(TimeDelta::minutes(11)), false),
            (cancelled, false),
            (pending, false),
            (awaiting, false),
            (held(TimeDelta::minutes(1)), true),
        ] {
            let ev = payment_for(&stored);
            let (outcome, journal) = deliver(Some(stored), false, closed, &ev).await;

            assert!(!outcome.unwrap());
            let steps = journal.steps();
            assert_eq!(steps.last().map(String::as_str), Some("commit"));
            assert!(!steps.iter().any(|s| s.starts_with("write_outbox")));
            assert!(!steps.contains(&"update_status".to_string()));
        }
    }

    #[tokio::test]
    async fn an_unknown_booking_is_a_committed_no_op() {
        let ev = payment_for(&held(TimeDelta::minutes(1)));
        let (outcome, journal) = deliver(None, false, false, &ev).await;

        assert!(!outcome.unwrap());
        assert_eq!(
            journal.steps(),
            ["begin", "mark_processed", "find_for_update", "commit"]
        );
    }
}
