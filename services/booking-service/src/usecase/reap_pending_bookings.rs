use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use tokio_util::sync::CancellationToken;

use crate::domain::{
    Booking, BookingCancelled, BookingError, DomainEvent, REASON_EVENT_CANCELLED,
    REASON_HOLD_EXPIRED, REASON_RESERVATION_TIMEOUT,
};
use crate::platform::port::{BookingRepository, Transactor, Tx};

pub const CLOSED_EVENT_SLOTS_PER_TICK: usize = 20;

#[derive(Clone, Copy)]
enum Claim {
    StaleOrExpired,
    OpenOfClosedEvent,
}

pub struct ReapPendingBookingsUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
    pending_timeout_secs: i64,
    max_per_tick: usize,
    closed_event_slots: usize,
}

impl ReapPendingBookingsUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
        pending_timeout_secs: i64,
        max_per_tick: usize,
        closed_event_slots: usize,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
            pending_timeout_secs,
            max_per_tick,
            closed_event_slots,
        }
    }

    pub async fn reap_tick(&self) -> Result<usize, BookingError> {
        let mut reaped = 0;

        let stale_budget = self.max_per_tick.saturating_sub(self.closed_event_slots);
        self.reap_stale(stale_budget, &mut reaped).await;
        self.reap_closed(self.max_per_tick - reaped, &mut reaped)
            .await?;
        self.reap_stale(self.max_per_tick - reaped, &mut reaped)
            .await;

        Ok(reaped)
    }

    async fn reap_stale(&self, budget: usize, reaped: &mut usize) {
        if let Err(err) = self.reap_up_to(Claim::StaleOrExpired, budget, reaped).await {
            tracing::error!(err = %err, "booking reaper could not cancel stale bookings this tick");
        }
    }

    async fn reap_closed(&self, budget: usize, reaped: &mut usize) -> Result<(), BookingError> {
        self.reap_up_to(Claim::OpenOfClosedEvent, budget, reaped)
            .await
    }

    async fn reap_up_to(
        &self,
        claim: Claim,
        budget: usize,
        reaped: &mut usize,
    ) -> Result<(), BookingError> {
        let mut claimed = 0;

        while claimed < budget {
            let mut tx = self.transactor.begin().await?;

            let Some((booking, reason)) = self.claim_next(&mut tx, claim).await? else {
                tx.commit().await?;
                break;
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
            *reaped += 1;
            claimed += 1;
        }

        Ok(())
    }

    async fn claim_next(
        &self,
        tx: &mut Tx,
        claim: Claim,
    ) -> Result<Option<(Booking, &'static str)>, BookingError> {
        let now = Utc::now();
        match claim {
            Claim::StaleOrExpired => {
                let stale = self
                    .booking_repository
                    .claim_oldest_stale_pending(tx, self.pending_timeout_secs)
                    .await?;
                if let Some(mut booking) = stale {
                    booking.cancel(REASON_RESERVATION_TIMEOUT)?;
                    return Ok(Some((booking, REASON_RESERVATION_TIMEOUT)));
                }

                let expired = self
                    .booking_repository
                    .claim_oldest_expired_hold(tx, now)
                    .await?;
                Ok(expired
                    .and_then(|mut b| b.expire_hold(now).then_some(b))
                    .map(|booking| (booking, REASON_HOLD_EXPIRED)))
            }
            Claim::OpenOfClosedEvent => {
                let closed = self
                    .booking_repository
                    .claim_open_booking_of_closed_event(tx)
                    .await?;
                Ok(closed
                    .and_then(|mut b| b.cancel_for_event(now).then_some(b))
                    .map(|booking| (booking, REASON_EVENT_CANCELLED)))
            }
        }
    }

    pub async fn run(self, shutdown: CancellationToken, interval: Duration) {
        tracing::info!(
            interval_secs = interval.as_secs(),
            pending_timeout_secs = self.pending_timeout_secs,
            closed_event_slots = self.closed_event_slots,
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
                    Ok(n) => tracing::info!(reaped = n, "cancelled stale bookings, expired holds and bookings of cancelled events"),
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
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_| Ok(None));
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
        closed_slots: usize,
    ) -> ReapPendingBookingsUseCase {
        ReapPendingBookingsUseCase::new(
            Arc::new(transactor(journal)),
            Arc::new(repo),
            120,
            cap,
            closed_slots,
        )
    }

    #[tokio::test]
    async fn every_stale_booking_is_cancelled_in_its_own_transaction_until_none_are_left() {
        let journal = Journal::default();
        let repo = repository(&journal, vec![stale_booking(), stale_booking()], None);

        let reaped = reaper(&journal, repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await
            .unwrap();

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
                "begin",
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

        let reaped = reaper(&journal, repo, 2, 0).reap_tick().await.unwrap();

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
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_| Ok(None));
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

        let reaped = reaper(&journal, repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await
            .unwrap();

        assert_eq!(reaped, 1);
    }

    #[tokio::test]
    async fn a_tick_drains_stale_pending_then_expired_holds_then_closed_events_within_its_cap() {
        let journal = Journal::default();
        let now = Utc::now();
        let mut expired = stale_booking();
        expired
            .hold(
                now - chrono::TimeDelta::minutes(11),
                chrono::TimeDelta::minutes(10),
            )
            .unwrap();
        let mut confirmed = stale_booking();
        confirmed.hold(now, chrono::TimeDelta::minutes(10)).unwrap();
        confirmed.confirm(now).unwrap();
        let mut repo = MockBookingRepository::new();
        let (j, mut stale) = (journal.clone(), vec![stale_booking()].into_iter());
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _| {
                j.note("claim stale");
                Ok(stale.next())
            });
        let (j, mut holds) = (journal.clone(), vec![expired].into_iter());
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _| {
                j.note("claim hold");
                Ok(holds.next())
            });
        let (j, mut closed) = (
            journal.clone(),
            vec![confirmed, stale_booking()].into_iter(),
        );
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_| {
                j.note("claim closed");
                Ok(closed.next())
            });
        repo.expect_update_status()
            .withf(|_, b| b.status == BookingStatus::Cancelled)
            .returning(|_, _| Ok(()));
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, e| {
            let DomainEvent::BookingCancelled(c) = e else {
                panic!("the reaper publishes only BookingCancelled");
            };
            j.note(&c.reason);
            Ok(())
        });
        let reaper = reaper(&journal, repo, 3, 1);

        let first = reaper.reap_tick().await.unwrap();
        let second = reaper.reap_tick().await.unwrap();

        assert_eq!((first, second), (3, 1));
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "claim stale",
                "reservation_timeout",
                "commit",
                "begin",
                "claim stale",
                "claim hold",
                "hold_expired",
                "commit",
                "begin",
                "claim closed",
                "event_cancelled",
                "commit",
                "begin",
                "claim stale",
                "claim hold",
                "commit",
                "begin",
                "claim closed",
                "event_cancelled",
                "commit",
                "begin",
                "claim closed",
                "commit",
                "begin",
                "claim stale",
                "claim hold",
                "commit",
            ]
        );
    }

    #[tokio::test]
    async fn a_full_stale_queue_leaves_the_closed_event_slice_to_closed_bookings() {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _| {
                j.note("claim stale");
                Ok(Some(stale_booking()))
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _| Ok(None));
        let j = journal.clone();
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_| {
                j.note("claim closed");
                Ok(Some(stale_booking()))
            });
        repo.expect_update_status().returning(|_, _| Ok(()));
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, e| {
            let DomainEvent::BookingCancelled(c) = e else {
                panic!("the reaper publishes only BookingCancelled");
            };
            j.note(&c.reason);
            Ok(())
        });

        let reaped = reaper(&journal, repo, 3, 1).reap_tick().await.unwrap();

        assert_eq!(reaped, 3);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "claim stale",
                "reservation_timeout",
                "commit",
                "begin",
                "claim stale",
                "reservation_timeout",
                "commit",
                "begin",
                "claim closed",
                "event_cancelled",
                "commit",
            ]
        );
    }

    #[tokio::test]
    async fn a_stale_booking_that_cannot_be_cancelled_does_not_block_the_closed_event_drain() {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _| {
                j.note("claim stale");
                Ok(Some(stale_booking()))
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _| Ok(None));
        let j = journal.clone();
        let mut closed = vec![stale_booking()].into_iter();
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_| {
                j.note("claim closed");
                Ok(closed.next())
            });
        repo.expect_update_status()
            .withf(|_, b| b.failure_reason.as_deref() == Some(REASON_RESERVATION_TIMEOUT))
            .returning(|_, _| {
                Err(BookingError::Repository {
                    message: "row is locked by a poison update".to_string(),
                    sqlstate: None,
                })
            });
        repo.expect_update_status()
            .withf(|_, b| b.failure_reason.as_deref() == Some(REASON_EVENT_CANCELLED))
            .returning(|_, _| Ok(()));
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, e| {
            let DomainEvent::BookingCancelled(c) = e else {
                panic!("the reaper publishes only BookingCancelled");
            };
            j.note(&c.reason);
            Ok(())
        });

        let reaped = reaper(&journal, repo, 3, 1).reap_tick().await.unwrap();

        assert_eq!(reaped, 1);
        assert!(journal.steps().iter().any(|s| s == "event_cancelled"));
    }
}
