use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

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

impl Claim {
    fn phase(self) -> &'static str {
        match self {
            Claim::StaleOrExpired => "stale",
            Claim::OpenOfClosedEvent => "closed",
        }
    }
}

#[derive(Default)]
struct Tick {
    claimed: usize,
    reaped: usize,
    quarantined: usize,
    failed: Vec<Uuid>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct TickOutcome {
    pub reaped: usize,
    pub quarantined: usize,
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

    pub async fn reap_tick(&self) -> TickOutcome {
        let mut tick = Tick::default();

        let stale_budget = self.max_per_tick.saturating_sub(self.closed_event_slots);
        self.reap_up_to(Claim::StaleOrExpired, stale_budget, &mut tick)
            .await;
        self.reap_up_to(
            Claim::OpenOfClosedEvent,
            self.max_per_tick - tick.claimed,
            &mut tick,
        )
        .await;
        self.reap_up_to(
            Claim::StaleOrExpired,
            self.max_per_tick - tick.claimed,
            &mut tick,
        )
        .await;

        TickOutcome {
            reaped: tick.reaped,
            quarantined: tick.quarantined,
        }
    }

    async fn reap_up_to(&self, claim: Claim, budget: usize, tick: &mut Tick) {
        let mut claimed = 0;

        while claimed < budget {
            let mut tx = match self.transactor.begin().await {
                Ok(tx) => tx,
                Err(err) => return report_phase_error(claim, "transaction", &err),
            };

            let next = match self.claim_next(&mut tx, claim, &tick.failed).await {
                Ok(next) => next,
                Err(err) => {
                    drop(tx);
                    let BookingError::UnreadableBooking { booking_id, .. } = &err else {
                        return report_phase_error(claim, "claim", &err);
                    };
                    let booking_id = *booking_id;
                    claimed += 1;
                    tick.claimed += 1;
                    self.set_aside(claim, tick, booking_id, "unreadable booking", &err)
                        .await;
                    continue;
                }
            };

            let Some((booking, reason)) = next else {
                if let Err(err) = tx.commit().await {
                    return report_phase_error(claim, "transaction", &err);
                }
                return;
            };
            claimed += 1;
            tick.claimed += 1;

            let id = booking.id;
            match self.cancel(&mut tx, &booking, reason).await {
                Ok(()) => match tx.commit().await {
                    Ok(()) => tick.reaped += 1,
                    Err(err) => self.set_aside(claim, tick, id, "transaction", &err).await,
                },
                Err(err) => {
                    drop(tx);
                    self.set_aside(claim, tick, id, "stuck booking", &err).await;
                }
            }
        }
    }

    async fn set_aside(
        &self,
        claim: Claim,
        tick: &mut Tick,
        booking_id: Uuid,
        error_class: &'static str,
        err: &BookingError,
    ) {
        skip_booking(claim, tick, booking_id, error_class, err);
        self.quarantine(claim, booking_id, tick).await;
    }

    async fn quarantine(&self, claim: Claim, booking_id: Uuid, tick: &mut Tick) {
        let written = async {
            let mut tx = self.transactor.begin().await?;
            self.booking_repository
                .quarantine_booking(&mut tx, booking_id)
                .await?;
            tx.commit().await
        }
        .await;
        match written {
            Ok(()) => tick.quarantined += 1,
            Err(err) => report_failure(claim, "quarantine", Some(booking_id), &err),
        }
    }

    async fn cancel(
        &self,
        tx: &mut Tx,
        booking: &Booking,
        reason: &'static str,
    ) -> Result<(), BookingError> {
        self.booking_repository.update_status(tx, booking).await?;

        let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
            booking.id,
            booking.user_id,
            booking.event_id,
            booking.seat_ids.clone(),
            reason.to_string(),
            booking.updated_at,
        ));
        self.booking_repository.write_outbox(tx, &cancelled).await
    }

    async fn claim_next(
        &self,
        tx: &mut Tx,
        claim: Claim,
        excluded: &[Uuid],
    ) -> Result<Option<(Booking, &'static str)>, BookingError> {
        let now = Utc::now();
        match claim {
            Claim::StaleOrExpired => {
                let stale = self
                    .booking_repository
                    .claim_oldest_stale_pending(tx, self.pending_timeout_secs, excluded)
                    .await?;
                if let Some(mut booking) = stale {
                    booking.cancel(REASON_RESERVATION_TIMEOUT)?;
                    return Ok(Some((booking, REASON_RESERVATION_TIMEOUT)));
                }

                let expired = self
                    .booking_repository
                    .claim_oldest_expired_hold(tx, now, excluded)
                    .await?;
                Ok(expired
                    .and_then(|mut b| b.expire_hold(now).then_some(b))
                    .map(|booking| (booking, REASON_HOLD_EXPIRED)))
            }
            Claim::OpenOfClosedEvent => {
                let closed = self
                    .booking_repository
                    .claim_open_booking_of_closed_event(tx, excluded)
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
                _ = ticker.tick() => {
                    let outcome = self.reap_tick().await;
                    if outcome != TickOutcome::default() {
                        tracing::info!(
                            reaped = outcome.reaped,
                            quarantined = outcome.quarantined,
                            "booking reaper tick: cancelled stale bookings, expired holds and bookings of cancelled events; quarantined bookings it could not cancel or read"
                        );
                    }
                }
            }
        }
    }
}

fn skip_booking(
    claim: Claim,
    tick: &mut Tick,
    id: Uuid,
    error_class: &'static str,
    err: &BookingError,
) {
    report_failure(claim, error_class, Some(id), err);
    tick.failed.push(id);
}

fn report_phase_error(claim: Claim, error_class: &'static str, err: &BookingError) {
    report_failure(claim, error_class, None, err);
}

fn report_failure(
    claim: Claim,
    error_class: &'static str,
    booking_id: Option<Uuid>,
    err: &BookingError,
) {
    metrics::counter!(
        "booking_reaper_errors_total",
        "phase" => claim.phase(),
        "error_class" => error_class
    )
    .increment(1);
    tracing::error!(
        phase = claim.phase(),
        error_class = error_class,
        booking_id = ?booking_id,
        err = %err,
        "booking reaper phase error"
    );
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;

    use uuid::Uuid;

    use super::*;
    use crate::domain::{Booking, BookingStatus};
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn stale_booking() -> Booking {
        booking_for(Uuid::new_v4())
    }

    fn booking_for(event_id: Uuid) -> Booking {
        Booking::request(Uuid::new_v4(), event_id, vec![Uuid::new_v4()]).unwrap()
    }

    fn expired_hold() -> Booking {
        let mut booking = stale_booking();
        booking
            .hold(
                Utc::now() - chrono::TimeDelta::minutes(11),
                chrono::TimeDelta::minutes(10),
            )
            .unwrap();
        booking
    }

    fn stuck_row() -> BookingError {
        BookingError::Repository {
            message: "row cannot be updated".to_string(),
            sqlstate: None,
        }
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
            .withf(|_, secs, _| *secs == 120)
            .returning(move |_, _, _| {
                j.note("claim");
                Ok(queue.next())
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
        repo.expect_quarantine_booking().returning(|_, _| Ok(()));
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
            .reaped;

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

        let reaped = reaper(&journal, repo, 2, 0).reap_tick().await.reaped;

        let claims = journal.steps().iter().filter(|s| *s == "claim").count();
        assert_eq!((reaped, claims), (2, 2));
    }

    #[tokio::test]
    async fn an_expired_hold_is_cancelled_and_published_as_hold_expired() {
        let journal = Journal::default();
        let mut repo = MockBookingRepository::new();
        repo.expect_claim_oldest_stale_pending()
            .returning(|_, _, _| Ok(None));
        let mut holds = vec![expired_hold()].into_iter();
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _, _| Ok(holds.next()));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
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
            .reaped;

        assert_eq!(reaped, 1);
    }

    #[tokio::test]
    async fn a_tick_drains_stale_pending_then_expired_holds_then_closed_events_within_its_cap() {
        let journal = Journal::default();
        let now = Utc::now();
        let expired = expired_hold();
        let mut confirmed = stale_booking();
        confirmed.hold(now, chrono::TimeDelta::minutes(10)).unwrap();
        confirmed.confirm(now).unwrap();
        let mut repo = MockBookingRepository::new();
        let (j, mut stale) = (journal.clone(), vec![stale_booking()].into_iter());
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, _| {
                j.note("claim stale");
                Ok(stale.next())
            });
        let (j, mut holds) = (journal.clone(), vec![expired].into_iter());
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _, _| {
                j.note("claim hold");
                Ok(holds.next())
            });
        let (j, mut closed) = (
            journal.clone(),
            vec![confirmed, stale_booking()].into_iter(),
        );
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, _| {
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

        let first = reaper.reap_tick().await.reaped;
        let second = reaper.reap_tick().await.reaped;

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
            .returning(move |_, _, _| {
                j.note("claim stale");
                Ok(Some(stale_booking()))
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        let j = journal.clone();
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, _| {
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

        let reaped = reaper(&journal, repo, 3, 1).reap_tick().await.reaped;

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
        repo.expect_quarantine_booking().returning(|_, _| Ok(()));
        let j = journal.clone();
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, _| {
                j.note("claim stale");
                Ok(Some(stale_booking()))
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        let j = journal.clone();
        let mut closed = vec![stale_booking()].into_iter();
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, _| {
                j.note("claim closed");
                Ok(closed.next())
            });
        repo.expect_update_status()
            .withf(|_, b| b.failure_reason.as_deref() == Some(REASON_RESERVATION_TIMEOUT))
            .returning(|_, _| Err(stuck_row()));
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

        let reaped = reaper(&journal, repo, 3, 1).reap_tick().await.reaped;

        assert_eq!(reaped, 1);
        assert!(journal.steps().iter().any(|s| s == "event_cancelled"));
    }

    #[tokio::test]
    async fn a_stale_row_that_always_fails_is_skipped_and_the_rest_of_the_tick_still_reaps() {
        let poison = stale_booking();
        let poison_id = poison.id;
        let next = stale_booking();
        let pending = Arc::new(Mutex::new(vec![poison, next]));
        let mut repo = MockBookingRepository::new();
        repo.expect_quarantine_booking().returning(|_, _| Ok(()));
        let rows = Arc::clone(&pending);
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, excluded| {
                Ok(rows
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| !excluded.contains(&b.id))
                    .cloned())
            });
        let mut holds = vec![expired_hold()].into_iter();
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _, _| Ok(holds.next()));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
        let rows = Arc::clone(&pending);
        repo.expect_update_status().returning(move |_, b| {
            if b.id == poison_id {
                return Err(stuck_row());
            }
            rows.lock().unwrap().retain(|row| row.id != b.id);
            Ok(())
        });
        repo.expect_write_outbox().returning(|_, _| Ok(()));

        let reaped = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await
            .reaped;

        assert_eq!(reaped, 2);
        assert_eq!(
            pending
                .lock()
                .unwrap()
                .iter()
                .map(|b| b.id)
                .collect::<Vec<_>>(),
            vec![poison_id]
        );
    }

    #[tokio::test]
    async fn a_closed_booking_that_always_fails_is_skipped_and_the_rest_of_its_event_and_the_stale_pass_still_run(
    ) {
        let event = Uuid::new_v4();
        let failing = booking_for(event);
        let failing_id = failing.id;
        let other = booking_for(event);
        let stale = stale_booking();
        let pending = Arc::new(Mutex::new(vec![failing, other, stale]));
        let closed_seen = Arc::new(AtomicBool::new(false));
        let mut repo = MockBookingRepository::new();
        repo.expect_quarantine_booking().returning(|_, _| Ok(()));
        let (rows, seen) = (Arc::clone(&pending), Arc::clone(&closed_seen));
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, excluded| {
                if !seen.load(Ordering::SeqCst) {
                    return Ok(None);
                }
                Ok(rows
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| b.event_id != event && !excluded.contains(&b.id))
                    .cloned())
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        let (rows, seen) = (Arc::clone(&pending), Arc::clone(&closed_seen));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, excluded| {
                seen.store(true, Ordering::SeqCst);
                Ok(rows
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| b.event_id == event && !excluded.contains(&b.id))
                    .cloned())
            });
        let rows = Arc::clone(&pending);
        repo.expect_update_status().returning(move |_, b| {
            if b.id == failing_id {
                return Err(stuck_row());
            }
            rows.lock().unwrap().retain(|row| row.id != b.id);
            Ok(())
        });
        repo.expect_write_outbox().returning(|_, _| Ok(()));

        let reaped = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await
            .reaped;

        assert_eq!(reaped, 2);
        assert_eq!(
            pending
                .lock()
                .unwrap()
                .iter()
                .map(|b| b.id)
                .collect::<Vec<_>>(),
            vec![failing_id]
        );
    }

    #[tokio::test]
    async fn failing_rows_past_the_phase_budget_are_quarantined_and_the_healthy_row_is_reached_on_the_next_tick(
    ) {
        let poisoned: Vec<Booking> = (0..3).map(|_| stale_booking()).collect();
        let poisoned_ids: Vec<Uuid> = poisoned.iter().map(|b| b.id).collect();
        let healthy = stale_booking();
        let healthy_id = healthy.id;
        let mut queued: Vec<(Booking, bool)> = poisoned.into_iter().map(|b| (b, false)).collect();
        queued.push((healthy, false));
        let rows = Arc::new(Mutex::new(queued));
        let mut repo = MockBookingRepository::new();
        let claimable = Arc::clone(&rows);
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, excluded| {
                Ok(claimable
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|(b, quarantined)| !quarantined && !excluded.contains(&b.id))
                    .map(|(b, _)| b.clone()))
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
        let failing = poisoned_ids.clone();
        let cancelled = Arc::clone(&rows);
        repo.expect_update_status().returning(move |_, b| {
            if failing.contains(&b.id) {
                return Err(stuck_row());
            }
            cancelled.lock().unwrap().retain(|(row, _)| row.id != b.id);
            Ok(())
        });
        let quarantined = Arc::clone(&rows);
        repo.expect_quarantine_booking().returning(move |_, id| {
            for (row, flag) in quarantined.lock().unwrap().iter_mut() {
                if row.id == id {
                    *flag = true;
                }
            }
            Ok(())
        });
        repo.expect_write_outbox().returning(|_, _| Ok(()));
        let reaper = reaper(&Journal::default(), repo, 3, 1);

        let first = reaper.reap_tick().await;
        let second = reaper.reap_tick().await;

        assert_eq!(
            (first, second),
            (
                TickOutcome {
                    reaped: 0,
                    quarantined: 3
                },
                TickOutcome {
                    reaped: 1,
                    quarantined: 0
                }
            )
        );
        let left: Vec<Uuid> = rows.lock().unwrap().iter().map(|(b, _)| b.id).collect();
        assert_eq!(left, poisoned_ids);
        assert!(!left.contains(&healthy_id));
    }

    #[tokio::test]
    async fn a_booking_that_cannot_be_read_is_quarantined_by_its_id_and_the_tick_goes_on() {
        let unreadable = Uuid::new_v4();
        let mut claims = 0;
        let mut repo = MockBookingRepository::new();
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, _| {
                claims += 1;
                if claims == 1 {
                    Err(BookingError::UnreadableBooking {
                        booking_id: unreadable,
                        reason: "unknown booking status".to_string(),
                    })
                } else {
                    Ok(None)
                }
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
        repo.expect_quarantine_booking()
            .withf(move |_, id| *id == unreadable)
            .times(1)
            .returning(|_, _| Ok(()));

        let outcome = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await;

        assert_eq!(
            outcome,
            TickOutcome {
                reaped: 0,
                quarantined: 1
            }
        );
    }
}
