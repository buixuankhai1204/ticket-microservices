use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::domain::{
    Booking, BookingCancelled, BookingError, BookingStatus, DomainEvent, REASON_EVENT_CANCELLED,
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
    failed: Vec<Uuid>,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct TickOutcome {
    pub reaped: usize,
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
        self.reap_tick_until(&CancellationToken::new()).await
    }

    async fn reap_tick_until(&self, shutdown: &CancellationToken) -> TickOutcome {
        let mut tick = Tick::default();

        let stale_budget = self.max_per_tick.saturating_sub(self.closed_event_slots);
        self.reap_up_to(Claim::StaleOrExpired, stale_budget, shutdown, &mut tick)
            .await;
        self.reap_up_to(
            Claim::OpenOfClosedEvent,
            self.max_per_tick - tick.claimed,
            shutdown,
            &mut tick,
        )
        .await;
        self.reap_up_to(
            Claim::StaleOrExpired,
            self.max_per_tick - tick.claimed,
            shutdown,
            &mut tick,
        )
        .await;

        TickOutcome {
            reaped: tick.reaped,
        }
    }

    async fn reap_up_to(
        &self,
        claim: Claim,
        budget: usize,
        shutdown: &CancellationToken,
        tick: &mut Tick,
    ) {
        let mut claimed = 0;

        while claimed < budget && !shutdown.is_cancelled() {
            let mut tx = match self.transactor.begin().await {
                Ok(tx) => tx,
                Err(err) => return report_phase_error(claim, "transaction", &err),
            };

            let next = match self.claim_next(&mut tx, claim, &tick.failed).await {
                Ok(next) => next,
                Err(err) => {
                    drop(tx);
                    claimed += 1;
                    tick.claimed += 1;
                    match &err {
                        BookingError::UnreadableBooking { booking_id, .. } => {
                            skip_booking(claim, tick, *booking_id, "unreadable booking", &err)
                        }
                        BookingError::ClaimedRowFailed { booking_id, .. } => {
                            skip_booking(claim, tick, *booking_id, "claimed row", &err)
                        }
                        _ => return report_phase_error(claim, "claim", &err),
                    }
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
                    Err(err) => {
                        self.settle_commit(claim, tick, &booking, reason, &err)
                            .await
                    }
                },
                Err(err) => {
                    drop(tx);
                    skip_booking(claim, tick, id, "stuck booking", &err);
                }
            }
        }
    }

    async fn settle_commit(
        &self,
        claim: Claim,
        tick: &mut Tick,
        booking: &Booking,
        reason: &'static str,
        err: &BookingError,
    ) {
        match self.landed(booking.id, reason).await {
            Ok(true) => tick.reaped += 1,
            Ok(false) => skip_booking(claim, tick, booking.id, "transaction", err),
            Err(read_err) => {
                report_failure(claim, "transaction", Some(booking.id), &read_err);
                skip_booking(claim, tick, booking.id, "transaction", err);
            }
        }
    }

    async fn landed(&self, booking_id: Uuid, reason: &str) -> Result<bool, BookingError> {
        let mut tx = self.transactor.begin().await?;
        let booking = self
            .booking_repository
            .find_by_id(&mut tx, booking_id)
            .await?;
        tx.commit().await?;
        Ok(booking.status == BookingStatus::Cancelled
            && booking.failure_reason.as_deref() == Some(reason))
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
                    let id = booking.id;
                    booking
                        .cancel(REASON_RESERVATION_TIMEOUT)
                        .map_err(|_| refused(id))?;
                    return Ok(Some((booking, REASON_RESERVATION_TIMEOUT)));
                }

                let expired = self
                    .booking_repository
                    .claim_oldest_expired_hold(tx, now, excluded)
                    .await?;
                match expired {
                    Some(mut booking) => {
                        if booking.expire_hold(now) {
                            Ok(Some((booking, REASON_HOLD_EXPIRED)))
                        } else {
                            Err(refused(booking.id))
                        }
                    }
                    None => Ok(None),
                }
            }
            Claim::OpenOfClosedEvent => {
                let closed = self
                    .booking_repository
                    .claim_open_booking_of_closed_event(tx, excluded)
                    .await?;
                match closed {
                    Some(mut booking) => {
                        if booking.cancel_for_event(now) {
                            Ok(Some((booking, REASON_EVENT_CANCELLED)))
                        } else {
                            Err(refused(booking.id))
                        }
                    }
                    None => Ok(None),
                }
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
                    let outcome = self.reap_tick_until(&shutdown).await;
                    if outcome != TickOutcome::default() {
                        tracing::info!(
                            reaped = outcome.reaped,
                            "booking reaper tick: cancelled stale bookings, expired holds and bookings of cancelled events"
                        );
                    }
                }
            }
        }
    }
}

fn refused(booking_id: Uuid) -> BookingError {
    BookingError::ClaimedRowFailed {
        booking_id,
        message: "the domain refused the claimed booking".to_string(),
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
    use std::sync::Mutex;

    use uuid::Uuid;

    use super::*;
    use crate::domain::{Booking, BookingStatus, REASON_USER_CANCELLED};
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
    async fn rows_that_keep_failing_are_skipped_for_the_tick_and_both_phases_still_drain_the_rest()
    {
        let event = Uuid::new_v4();
        let failing_stale = stale_booking();
        let healthy_stale = stale_booking();
        let failing_closed = booking_for(event);
        let healthy_closed = booking_for(event);
        let poisoned = vec![failing_stale.id, failing_closed.id];
        let left = poisoned.clone();
        let pending = Arc::new(Mutex::new(vec![
            failing_stale,
            healthy_stale,
            failing_closed,
            healthy_closed,
        ]));
        let mut repo = MockBookingRepository::new();
        let rows = Arc::clone(&pending);
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, excluded| {
                Ok(rows
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| b.event_id != event && !excluded.contains(&b.id))
                    .cloned())
            });
        let mut holds = vec![expired_hold()].into_iter();
        repo.expect_claim_oldest_expired_hold()
            .returning(move |_, _, _| Ok(holds.next()));
        let rows = Arc::clone(&pending);
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, excluded| {
                Ok(rows
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| b.event_id == event && !excluded.contains(&b.id))
                    .cloned())
            });
        let rows = Arc::clone(&pending);
        repo.expect_update_status().returning(move |_, b| {
            if poisoned.contains(&b.id) {
                return Err(stuck_row());
            }
            rows.lock().unwrap().retain(|row| row.id != b.id);
            Ok(())
        });
        repo.expect_write_outbox().returning(|_, _| Ok(()));

        let outcome = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await;

        assert_eq!(outcome, TickOutcome { reaped: 3 });
        let remaining: Vec<Uuid> = pending.lock().unwrap().iter().map(|b| b.id).collect();
        assert_eq!(remaining, left);
    }

    #[tokio::test]
    async fn a_claimed_row_that_fails_to_load_on_a_non_decode_error_does_not_end_the_phase() {
        let failing = Uuid::new_v4();
        let healthy = stale_booking();
        let mut calls = 0;
        let mut repo = MockBookingRepository::new();
        repo.expect_claim_oldest_stale_pending()
            .returning(move |_, _, _| {
                calls += 1;
                match calls {
                    1 => Err(BookingError::ClaimedRowFailed {
                        booking_id: failing,
                        message: "canceling statement due to statement timeout".to_string(),
                    }),
                    2 => Ok(Some(healthy.clone())),
                    _ => Ok(None),
                }
            });
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        repo.expect_claim_open_booking_of_closed_event()
            .returning(|_, _| Ok(None));
        repo.expect_update_status().returning(|_, _| Ok(()));
        repo.expect_write_outbox().returning(|_, _| Ok(()));

        let outcome = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await;

        assert_eq!(outcome, TickOutcome { reaped: 1 });
    }

    #[tokio::test]
    async fn a_claimed_booking_the_domain_refuses_is_skipped_and_the_phase_goes_on() {
        let mut refused = stale_booking();
        refused.cancel(REASON_USER_CANCELLED).unwrap();
        let rows = Arc::new(Mutex::new(vec![refused, stale_booking()]));
        let mut repo = MockBookingRepository::new();
        repo.expect_claim_oldest_stale_pending()
            .returning(|_, _, _| Ok(None));
        repo.expect_claim_oldest_expired_hold()
            .returning(|_, _, _| Ok(None));
        let claimable = Arc::clone(&rows);
        repo.expect_claim_open_booking_of_closed_event()
            .returning(move |_, excluded| {
                Ok(claimable
                    .lock()
                    .unwrap()
                    .iter()
                    .find(|b| !excluded.contains(&b.id))
                    .cloned())
            });
        let cancelled = Arc::clone(&rows);
        repo.expect_update_status().returning(move |_, b| {
            cancelled.lock().unwrap().retain(|row| row.id != b.id);
            Ok(())
        });
        repo.expect_write_outbox().returning(|_, _| Ok(()));

        let outcome = reaper(&Journal::default(), repo, 100, CLOSED_EVENT_SLOTS_PER_TICK)
            .reap_tick()
            .await;

        assert_eq!(outcome, TickOutcome { reaped: 1 });
    }
}
