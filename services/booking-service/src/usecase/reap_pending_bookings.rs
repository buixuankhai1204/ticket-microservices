use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use tokio_util::sync::CancellationToken;

use crate::domain::{
    BookingCancelled, BookingError, DomainEvent, REASON_HOLD_EXPIRED, REASON_RESERVATION_TIMEOUT,
};
use crate::platform::port::{BookingRepository, Transactor};

pub struct ReapPendingBookingsUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
    pending_timeout_secs: i64,
    max_per_tick: usize,
}

impl ReapPendingBookingsUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
        pending_timeout_secs: i64,
        max_per_tick: usize,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
            pending_timeout_secs,
            max_per_tick,
        }
    }

    pub async fn reap_tick(&self) -> Result<usize, BookingError> {
        let mut reaped = 0;

        while reaped < self.max_per_tick {
            let mut tx = self.transactor.begin().await?;

            let stale = self
                .booking_repository
                .claim_oldest_stale_pending(&mut tx, self.pending_timeout_secs)
                .await?;

            let (booking, reason) = if let Some(mut booking) = stale {
                booking.cancel(REASON_RESERVATION_TIMEOUT)?;
                (booking, REASON_RESERVATION_TIMEOUT)
            } else {
                let now = Utc::now();
                let expired = self
                    .booking_repository
                    .claim_oldest_expired_hold(&mut tx, now)
                    .await?;
                let Some(booking) = expired.and_then(|mut b| b.expire_hold(now).then_some(b))
                else {
                    tx.commit().await?;
                    break;
                };
                (booking, REASON_HOLD_EXPIRED)
            };

            self.booking_repository
                .update_status(&mut tx, &booking)
                .await?;

            let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
                booking.id,
                booking.user_id,
                booking.event_id,
                booking.seat_ids.clone(),
                reason.to_string(),
                booking.updated_at,
            ));
            self.booking_repository
                .write_outbox(&mut tx, &cancelled)
                .await?;

            tx.commit().await?;
            reaped += 1;
        }

        Ok(reaped)
    }

    pub async fn run(self, shutdown: CancellationToken, interval: Duration) {
        tracing::info!(
            interval_secs = interval.as_secs(),
            pending_timeout_secs = self.pending_timeout_secs,
            "booking reaper started"
        );

        let mut ticker = tokio::time::interval(interval);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            tokio::select! {
                _ = shutdown.cancelled() => {
                    tracing::info!("booking reaper stopping");
                    return;
                }
                _ = ticker.tick() => match self.reap_tick().await {
                    Ok(0) => {}
                    Ok(n) => tracing::info!(reaped = n, "cancelled stale bookings and expired holds"),
                    Err(e) => tracing::error!(err = %e, "booking reaper tick failed"),
                },
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use super::*;
    use crate::domain::{Booking, BookingStatus};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn stale_booking() -> Booking {
        Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap()
    }

    fn repository(
        journal: &Journal,
        stale: Vec<Booking>,
        fail_outbox_for: Option<Uuid>,
    ) -> MockBookingRepository {
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        let mut queue = stale.into_iter();
        repo.expect_claim_oldest_stale_pending()
            .withf(|_, secs| *secs == 120)
            .returning(move |_, _| {
                j.note("claim");
                Ok(queue.next())
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _| Ok(None));
        let j = journal.clone();
        repo.expect_update_status()
            .withf(|_, b| {
                b.status == BookingStatus::Cancelled
                    && b.failure_reason.as_deref() == Some(REASON_RESERVATION_TIMEOUT)
            })
            .returning(move |_, _| {
                j.note("update_status");
                Ok(())
            });
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, e| {
            j.note("write_outbox");
            let reasoned = matches!(e, DomainEvent::BookingCancelled(c) if c.reason == REASON_RESERVATION_TIMEOUT);
            assert!(reasoned, "the reaper must publish reservation_timeout");
            if Some(e.aggregate_id()) == fail_outbox_for {
                Err(BookingError::Repository {
                    message: "connection reset".to_string(),
                    sqlstate: None,
                })
            } else {
                Ok(())
            }
        });
        repo
    }

    fn reaper(
        journal: &Journal,
        repo: MockBookingRepository,
        cap: usize,
    ) -> ReapPendingBookingsUseCase {
        ReapPendingBookingsUseCase::new(Arc::new(transactor(journal)), Arc::new(repo), 120, cap)
    }

    #[tokio::test]
    async fn every_stale_booking_is_cancelled_in_its_own_transaction_until_none_are_left() {
        let journal = Journal::default();
        let repo = repository(&journal, vec![stale_booking(), stale_booking()], None);

        let reaped = reaper(&journal, repo, 100).reap_tick().await.unwrap();

        assert_eq!(reaped, 2);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "claim",
                "update_status",
                "write_outbox",
                "commit",
                "begin",
                "claim",
                "update_status",
                "write_outbox",
                "commit",
                "begin",
                "claim",
                "commit",
            ]
        );
    }

    #[tokio::test]
    async fn a_tick_never_claims_more_than_its_cap() {
        let journal = Journal::default();
        let stale = vec![stale_booking(), stale_booking(), stale_booking()];
        let repo = repository(&journal, stale, None);

        let reaped = reaper(&journal, repo, 2).reap_tick().await.unwrap();

        let claims = journal.steps().iter().filter(|s| *s == "claim").count();
        assert_eq!((reaped, claims), (2, 2));
    }

    #[tokio::test]
    async fn an_expired_hold_is_cancelled_and_published_as_hold_expired() {
        let journal = Journal::default();
        let mut booking = stale_booking();
        booking
            .hold(
                Utc::now() - chrono::TimeDelta::minutes(11),
                chrono::TimeDelta::minutes(10),
            )
            .unwrap();
        let mut repo = MockBookingRepository::new();
        repo.expect_claim_oldest_stale_pending()
            .returning(|_, _| Ok(None));
        let mut holds = vec![booking].into_iter();
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _| Ok(holds.next()));
        repo.expect_update_status()
            .withf(|_, b| b.failure_reason.as_deref() == Some(REASON_HOLD_EXPIRED))
            .times(1)
            .returning(|_, _| Ok(()));
        repo.expect_write_outbox()
            .withf(|_, e| {
                matches!(e, DomainEvent::BookingCancelled(c) if c.reason == REASON_HOLD_EXPIRED)
            })
            .times(1)
            .returning(|_, _| Ok(()));

        let reaped = reaper(&journal, repo, 100).reap_tick().await.unwrap();

        assert_eq!(reaped, 1);
    }
}
