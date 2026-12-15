use std::sync::Arc;

use crate::domain::{BookingError, EventCancelled};
use crate::platform::port::{BookingRepository, Transactor};

pub struct RecordEventClosureUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
}

impl RecordEventClosureUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
        }
    }

    pub async fn execute(&self, ev: &EventCancelled) -> Result<bool, BookingError> {
        let mut tx = self.transactor.begin().await?;

        if self
            .booking_repository
            .mark_processed(&mut tx, ev.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(true);
        }

        self.booking_repository
            .record_event_closure(&mut tx, ev.ticketed_event_id, &ev.reason, ev.cancelled_at)
            .await?;

        tx.commit().await?;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use chrono::{DateTime, TimeZone, Utc};
    use uuid::Uuid;

    use super::*;
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    type Closure = (Uuid, String, DateTime<Utc>);

    async fn deliver(
        duplicate: bool,
        ev: &EventCancelled,
    ) -> (Result<bool, BookingError>, Journal, Vec<Closure>) {
        let journal = Journal::default();
        let recorded = Arc::new(Mutex::new(Vec::new()));
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        let expected_event_id = ev.event_id;
        repo.expect_mark_processed().returning(move |_, event_id| {
            assert_eq!(event_id, expected_event_id);
            j.note("mark_processed");
            Ok(duplicate)
        });
        let j = journal.clone();
        let sink = Arc::clone(&recorded);
        repo.expect_record_event_closure()
            .returning(move |_, event_id, reason, closed_at| {
                j.note("record_event_closure");
                sink.lock()
                    .unwrap()
                    .push((event_id, reason.to_string(), closed_at));
                Ok(())
            });
        let use_case =
            RecordEventClosureUseCase::new(Arc::new(transactor(&journal)), Arc::new(repo));
        let outcome = use_case.execute(ev).await;
        let recorded = recorded.lock().unwrap().clone();
        (outcome, journal, recorded)
    }

    #[tokio::test]
    async fn the_closure_is_recorded_once_in_the_dedupe_transaction_and_a_redelivery_changes_nothing(
    ) {
        let cancelled_at = Utc.with_ymd_and_hms(2030, 5, 1, 12, 0, 0).unwrap();
        let ev = EventCancelled {
            event_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            reason: "venue flooded".to_string(),
            cancelled_at,
        };

        let (outcome, journal, recorded) = deliver(false, &ev).await;
        assert!(!outcome.unwrap());
        assert_eq!(
            journal.steps(),
            ["begin", "mark_processed", "record_event_closure", "commit"]
        );
        assert_eq!(
            recorded,
            [(
                ev.ticketed_event_id,
                "venue flooded".to_string(),
                cancelled_at
            )]
        );

        let (outcome, journal, recorded) = deliver(true, &ev).await;
        assert!(outcome.unwrap());
        assert_eq!(journal.steps(), ["begin", "mark_processed", "commit"]);
        assert!(recorded.is_empty());
    }
}
