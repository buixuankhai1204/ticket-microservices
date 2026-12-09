use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{Booking, BookingError, Discount, DomainEvent, StarRedemptionRequested};
use crate::platform::port::{BookingRepository, Transactor};

pub struct RequestDiscountUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl RequestDiscountUseCase {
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
        user_id: Uuid,
        booking_id: Uuid,
        stars: i64,
    ) -> Result<Booking, BookingError> {
        let discount = Discount::request(stars)?;
        let request_id = discount.request_id;
        let now = Utc::now();
        let mut tx = self.transactor.begin().await?;

        let mut booking = self
            .booking_repository
            .find_for_update_by_user(&mut tx, booking_id, user_id)
            .await?;

        booking.request_discount(discount, now)?;
        self.booking_repository
            .update_pricing(&mut tx, &booking)
            .await?;
        let requested = DomainEvent::StarRedemptionRequested(StarRedemptionRequested::new(
            request_id,
            booking.id,
            booking.user_id,
            booking.event_id,
            stars,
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
    use std::sync::Mutex;

    use chrono::TimeDelta;

    use super::*;
    use crate::domain::DiscountStatus;
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn held(subtotal: Option<i64>, since: TimeDelta) -> Booking {
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking
            .hold(Utc::now() - since, TimeDelta::minutes(10))
            .unwrap();
        booking.subtotal_minor = subtotal;
        booking
    }

    async fn request(
        stored: Booking,
        stars: i64,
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
            j.note(&format!(
                "update_pricing {}",
                booking.discount.as_ref().unwrap().status.as_str()
            ));
            Ok(())
        });
        let j = journal.clone();
        let sink = Arc::clone(&events);
        repo.expect_write_outbox().returning(move |_, event| {
            j.note(&format!("write_outbox {}", event.event_type()));
            sink.lock().unwrap().push(event.clone());
            Ok(())
        });

        let use_case = RequestDiscountUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        let outcome = use_case.execute(owner, id, stars).await;
        let events = events.lock().unwrap().clone();
        (outcome, journal, events)
    }

    #[tokio::test]
    async fn a_request_writes_the_pending_discount_and_its_event_in_one_transaction() {
        let (outcome, journal, events) =
            request(held(Some(1_000), TimeDelta::minutes(1)), 20).await;
        let booking = outcome.unwrap();
        let discount = booking.discount.unwrap();

        assert_eq!(discount.status, DiscountStatus::Pending);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "find_for_update_by_user",
                "update_pricing pending",
                "write_outbox StarRedemptionRequested",
                "commit"
            ]
        );
        let [DomainEvent::StarRedemptionRequested(event)] = events.as_slice() else {
            panic!("expected one StarRedemptionRequested, got {events:?}");
        };
        assert_eq!(event.event_id, discount.request_id);
        assert_eq!(
            (event.booking_id, event.user_id, event.stars),
            (booking.id, booking.user_id, 20)
        );
    }

    #[tokio::test]
    async fn a_refused_request_writes_nothing_and_an_invalid_amount_never_opens_a_transaction() {
        let (outcome, journal, events) = request(held(Some(1_000), TimeDelta::minutes(1)), 0).await;
        assert!(matches!(outcome, Err(BookingError::InvalidStars)));
        assert!(journal.steps().is_empty());
        assert!(events.is_empty());

        for (stored, expected) in [
            (held(None, TimeDelta::minutes(1)), "booking has no price"),
            (
                held(Some(1_000), TimeDelta::minutes(11)),
                "the seat hold has expired",
            ),
        ] {
            let (outcome, journal, events) = request(stored, 20).await;
            assert_eq!(outcome.unwrap_err().to_string(), expected);
            assert_eq!(journal.steps(), ["begin", "find_for_update_by_user"]);
            assert!(events.is_empty());
        }
    }
}
