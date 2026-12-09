use std::sync::Arc;

use crate::domain::{BookingError, StarRedemptionRejected};
use crate::platform::port::{BookingRepository, Transactor};

pub struct RejectDiscountUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl RejectDiscountUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, ev: &StarRedemptionRejected) -> Result<bool, BookingError> {
        let mut tx = self.transactor.begin().await?;

        if self
            .booking_repository
            .mark_processed(&mut tx, ev.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(true);
        }

        let mut booking = self
            .booking_repository
            .find_for_update(&mut tx, ev.booking_id)
            .await?;
        if booking.user_id != ev.user_id {
            return Err(BookingError::AnswerForAnotherUser);
        }

        if booking.reject_discount(ev.request_id, ev.reason.as_str()) {
            self.booking_repository
                .update_pricing(&mut tx, &booking)
                .await?;
        }

        tx.commit().await?;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use chrono::{TimeDelta, Utc};
    use uuid::Uuid;

    use super::*;
    use crate::domain::{Booking, Discount, DiscountStatus, RejectionReason};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn awaiting_answer() -> (Booking, Uuid) {
        let now = Utc::now();
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.subtotal_minor = Some(999);
        let discount = Discount::request(20).unwrap();
        let request_id = discount.request_id;
        booking.request_discount(discount, now).unwrap();
        (booking, request_id)
    }

    fn rejection(booking: &Booking, request_id: Uuid) -> StarRedemptionRejected {
        StarRedemptionRejected {
            event_id: Uuid::new_v4(),
            booking_id: booking.id,
            user_id: booking.user_id,
            request_id,
            stars: 20,
            reason: RejectionReason::InsufficientStars,
            occurred_at: Utc::now(),
        }
    }

    async fn deliver(
        stored: &Booking,
        duplicate: bool,
        ev: &StarRedemptionRejected,
    ) -> (Result<bool, BookingError>, Journal, Vec<Booking>) {
        let journal = Journal::default();
        let written = Arc::new(std::sync::Mutex::new(Vec::new()));
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_mark_processed().returning(move |_, _| {
            j.note("mark_processed");
            Ok(duplicate)
        });
        let j = journal.clone();
        let found = stored.clone();
        repo.expect_find_for_update().returning(move |_, _| {
            j.note("find_for_update");
            Ok(found.clone())
        });
        let j = journal.clone();
        let sink = Arc::clone(&written);
        repo.expect_update_pricing().returning(move |_, booking| {
            j.note("update_pricing");
            sink.lock().unwrap().push(booking.clone());
            Ok(())
        });
        let use_case = RejectDiscountUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        let outcome = use_case.execute(ev).await;
        let written = written.lock().unwrap().clone();
        (outcome, journal, written)
    }

    #[tokio::test]
    async fn the_rejection_of_the_pending_request_is_recorded_with_its_reason_in_one_transaction() {
        let (stored, request_id) = awaiting_answer();

        let (outcome, journal, written) =
            deliver(&stored, false, &rejection(&stored, request_id)).await;

        assert!(!outcome.unwrap());
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "mark_processed",
                "find_for_update",
                "update_pricing",
                "commit"
            ]
        );
        let [booking] = written.as_slice() else {
            panic!("expected one write, got {written:?}");
        };
        let discount = booking.discount.as_ref().unwrap();
        assert_eq!(discount.status, DiscountStatus::Rejected);
        assert_eq!(discount.reason.as_deref(), Some("insufficient_stars"));
        assert_eq!(booking.total_minor(), Some(999));
    }

    #[tokio::test]
    async fn a_duplicate_a_stale_answer_and_a_stranger_change_nothing() {
        let (stored, request_id) = awaiting_answer();

        let (outcome, journal, written) =
            deliver(&stored, true, &rejection(&stored, request_id)).await;
        assert!(outcome.unwrap());
        assert_eq!(journal.steps(), ["begin", "mark_processed", "commit"]);
        assert!(written.is_empty());

        let (outcome, journal, written) =
            deliver(&stored, false, &rejection(&stored, Uuid::new_v4())).await;
        assert!(!outcome.unwrap());
        assert_eq!(
            journal.steps(),
            ["begin", "mark_processed", "find_for_update", "commit"]
        );
        assert!(written.is_empty());

        let mut stranger = rejection(&stored, request_id);
        stranger.user_id = Uuid::new_v4();
        let (outcome, journal, written) = deliver(&stored, false, &stranger).await;
        assert!(matches!(outcome, Err(BookingError::AnswerForAnotherUser)));
        assert_eq!(
            journal.steps(),
            ["begin", "mark_processed", "find_for_update"]
        );
        assert!(written.is_empty());
    }
}
