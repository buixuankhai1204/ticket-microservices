use std::sync::Arc;

use chrono::{TimeDelta, Utc};

use crate::domain::{
    BookingCancelled, BookingError, BookingHeld, BookingStatus, DomainEvent, SeatReserved,
    REASON_BOOKING_QUARANTINED,
};
use crate::platform::port::{BookingRepository, Transactor};

pub struct HoldBookingUseCase {
    transactor: Arc<dyn Transactor>,
    booking_repository: Arc<dyn BookingRepository>,
    hold_ttl: TimeDelta,
}

impl HoldBookingUseCase {
    pub fn new(
        transactor: Arc<dyn Transactor>,
        booking_repository: Arc<dyn BookingRepository>,
        hold_ttl: TimeDelta,
    ) -> Self {
        Self {
            transactor,
            booking_repository,
            hold_ttl,
        }
    }

    pub async fn execute(&self, ev: &SeatReserved) -> Result<bool, BookingError> {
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

        let mut booking = self
            .booking_repository
            .find_for_update(&mut tx, ev.booking_id)
            .await?;

        if booking.status == BookingStatus::Pending && booking.reap_quarantined {
            booking.cancel(REASON_BOOKING_QUARANTINED)?;
            self.booking_repository
                .update_status(&mut tx, &booking)
                .await?;
            let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
                booking.id,
                booking.user_id,
                booking.event_id,
                booking.seat_ids.clone(),
                REASON_BOOKING_QUARANTINED.to_string(),
                booking.updated_at,
            ));
            self.booking_repository
                .write_outbox(&mut tx, &cancelled)
                .await?;
        } else if booking.status == BookingStatus::Pending {
            booking.hold(now, self.hold_ttl)?;
            booking.subtotal_minor = ev.total_price_minor;
            self.booking_repository
                .update_status(&mut tx, &booking)
                .await?;
            self.booking_repository
                .update_pricing(&mut tx, &booking)
                .await?;
            if let Some(hold_expires_at) = booking.hold_expires_at {
                let held = DomainEvent::BookingHeld(BookingHeld::new(
                    booking.id,
                    booking.user_id,
                    booking.event_id,
                    booking.seat_ids.clone(),
                    hold_expires_at,
                    booking.updated_at,
                ));
                self.booking_repository.write_outbox(&mut tx, &held).await?;
            }
        }

        tx.commit().await?;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use uuid::Uuid;

    use super::*;
    use crate::domain::Booking;
    use crate::platform::port::testing::{transactor, Journal};
    use crate::platform::port::MockBookingRepository;

    fn pending_booking() -> Booking {
        Booking::request(
            Uuid::new_v4(),
            Uuid::new_v4(),
            vec![Uuid::new_v4(), Uuid::new_v4()],
        )
        .unwrap()
    }

    fn seat_reserved(booking: &Booking) -> SeatReserved {
        SeatReserved {
            event_id: Uuid::new_v4(),
            booking_id: booking.id,
            ticketed_event_id: booking.event_id,
            seat_ids: booking.seat_ids.clone(),
            total_price_minor: Some(12_550),
            reserved_at: Utc::now(),
        }
    }

    fn holding_for_ten_minutes(
        journal: &Journal,
        repo: MockBookingRepository,
    ) -> HoldBookingUseCase {
        HoldBookingUseCase::new(
            Arc::new(transactor(journal)),
            Arc::new(repo),
            TimeDelta::minutes(10),
        )
    }

    fn deadlock() -> BookingError {
        BookingError::Repository {
            message: "deadlock detected".to_string(),
            sqlstate: Some("40P01".to_string()),
        }
    }

    fn outcome<T>(fail_at: &str, step: &str, ok: T) -> Result<T, BookingError> {
        if fail_at == step {
            Err(deadlock())
        } else {
            Ok(ok)
        }
    }

    fn repository_walking(
        journal: &Journal,
        stored: &Booking,
        fail_at: &'static str,
    ) -> MockBookingRepository {
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_mark_processed().returning(move |_, _| {
            j.note("mark_processed");
            outcome(fail_at, "mark_processed", false)
        });
        let j = journal.clone();
        let found = stored.clone();
        repo.expect_find_for_update().returning(move |_, _| {
            j.note("find_for_update");
            outcome(fail_at, "find_for_update", found.clone())
        });
        let j = journal.clone();
        repo.expect_update_status().returning(move |_, _| {
            j.note("update_status");
            outcome(fail_at, "update_status", ())
        });
        let j = journal.clone();
        repo.expect_update_pricing().returning(move |_, _| {
            j.note("update_pricing");
            outcome(fail_at, "update_pricing", ())
        });
        let j = journal.clone();
        repo.expect_write_outbox().returning(move |_, _| {
            j.note("write_outbox");
            outcome(fail_at, "write_outbox", ())
        });
        repo
    }

    #[tokio::test]
    async fn seat_reserved_holds_and_prices_a_pending_booking_and_announces_it_before_committing() {
        let journal = Journal::default();
        let booking = pending_booking();
        let ev = seat_reserved(&booking);
        let (booking_id, ev_id) = (booking.id, ev.event_id);
        let expected = booking.clone();
        let mut repo = MockBookingRepository::new();
        let j = journal.clone();
        repo.expect_mark_processed()
            .withf(move |_, id| *id == ev_id)
            .times(1)
            .returning(move |_, _| {
                j.note("mark_processed");
                Ok(false)
            });
        let j = journal.clone();
        let found = booking.clone();
        repo.expect_find_for_update()
            .withf(move |_, id| *id == booking_id)
            .times(1)
            .returning(move |_, _| {
                j.note("find_for_update");
                Ok(found.clone())
            });
        let j = journal.clone();
        repo.expect_update_status()
            .withf(move |_, b| {
                b.id == booking_id
                    && b.status == BookingStatus::Held
                    && b.hold_expires_at == Some(b.updated_at + TimeDelta::minutes(10))
            })
            .times(1)
            .returning(move |_, _| {
                j.note("update_status");
                Ok(())
            });
        let j = journal.clone();
        repo.expect_update_pricing()
            .withf(move |_, b| b.id == booking_id && b.subtotal_minor == Some(12_550))
            .times(1)
            .returning(move |_, _| {
                j.note("update_pricing");
                Ok(())
            });
        let j = journal.clone();
        repo.expect_write_outbox()
            .withf(move |_, event| {
                matches!(event, DomainEvent::BookingHeld(held)
                    if held.booking_id == expected.id
                        && held.user_id == expected.user_id
                        && held.ticketed_event_id == expected.event_id
                        && held.seat_ids == expected.seat_ids
                        && held.hold_expires_at == held.occurred_at + TimeDelta::minutes(10))
            })
            .times(1)
            .returning(move |_, _| {
                j.note("write_outbox");
                Ok(())
            });
        let use_case = holding_for_ten_minutes(&journal, repo);

        let already = use_case.execute(&ev).await.unwrap();

        assert!(!already);
        assert_eq!(
            journal.steps(),
            [
                "begin",
                "mark_processed",
                "find_for_update",
                "update_status",
                "update_pricing",
                "write_outbox",
                "commit"
            ]
        );
    }

    #[tokio::test]
    async fn a_seat_reserved_without_a_total_holds_the_booking_unpriced() {
        let journal = Journal::default();
        let booking = pending_booking();
        let ev = SeatReserved {
            total_price_minor: None,
            ..seat_reserved(&booking)
        };
        let mut repo = MockBookingRepository::new();
        repo.expect_mark_processed().returning(|_, _| Ok(false));
        repo.expect_find_for_update()
            .returning(move |_, _| Ok(booking.clone()));
        repo.expect_update_status().returning(|_, _| Ok(()));
        repo.expect_update_pricing()
            .withf(|_, b| b.status == BookingStatus::Held && b.subtotal_minor.is_none())
            .times(1)
            .returning(|_, _| Ok(()));
        repo.expect_write_outbox().returning(|_, _| Ok(()));
        let use_case = holding_for_ten_minutes(&journal, repo);

        let already = use_case.execute(&ev).await.unwrap();

        assert!(!already);
        assert!(journal.committed());
    }

    #[tokio::test]
    async fn a_duplicate_event_is_committed_and_reported_without_touching_the_booking() {
        let journal = Journal::default();
        let booking = pending_booking();
        let mut repo = MockBookingRepository::new();
        repo.expect_mark_processed()
            .times(1)
            .returning(|_, _| Ok(true));
        let use_case = holding_for_ten_minutes(&journal, repo);

        let already = use_case.execute(&seat_reserved(&booking)).await.unwrap();

        assert!(already);
        assert_eq!(journal.steps(), ["begin", "commit"]);
    }

    #[tokio::test]
    async fn a_booking_that_is_no_longer_pending_is_neither_changed_nor_announced() {
        let now = Utc::now();
        let mut held = pending_booking();
        held.hold(now, TimeDelta::minutes(10)).unwrap();
        let mut confirmed = held.clone();
        confirmed.confirm(now).unwrap();
        let mut cancelled = pending_booking();
        cancelled.cancel("seat_unavailable").unwrap();

        for booking in [held, confirmed, cancelled] {
            let journal = Journal::default();
            let repo = repository_walking(&journal, &booking, "");
            let use_case = holding_for_ten_minutes(&journal, repo);

            let already = use_case.execute(&seat_reserved(&booking)).await.unwrap();

            assert!(!already);
            assert_eq!(
                journal.steps(),
                ["begin", "mark_processed", "find_for_update", "commit"],
                "{:?}",
                booking.status
            );
        }
    }

    #[tokio::test]
    async fn a_failure_at_any_step_rolls_back_and_reaches_the_consumer_unchanged() {
        for fail_at in [
            "mark_processed",
            "find_for_update",
            "update_status",
            "update_pricing",
            "write_outbox",
        ] {
            let journal = Journal::default();
            let booking = pending_booking();
            let repo = repository_walking(&journal, &booking, fail_at);
            let use_case = holding_for_ten_minutes(&journal, repo);

            let err = use_case
                .execute(&seat_reserved(&booking))
                .await
                .unwrap_err();

            assert!(
                matches!(&err, BookingError::Repository { sqlstate: Some(code), .. } if code == "40P01"),
                "{fail_at}: {err:?}"
            );
            assert!(
                !journal.committed(),
                "{fail_at} must not commit: {:?}",
                journal.steps()
            );
        }
    }

    #[tokio::test]
    async fn a_late_seat_reserved_for_a_quarantined_booking_cancels_it_and_never_holds_it() {
        let journal = Journal::default();
        let mut booking = pending_booking();
        booking.reap_quarantined = true;
        let ev = seat_reserved(&booking);
        let found = booking.clone();
        let mut repo = MockBookingRepository::new();
        repo.expect_mark_processed().returning(|_, _| Ok(false));
        repo.expect_find_for_update()
            .returning(move |_, _| Ok(found.clone()));
        repo.expect_update_status()
            .withf(|_, b| {
                b.status == BookingStatus::Cancelled
                    && b.failure_reason.as_deref() == Some(REASON_BOOKING_QUARANTINED)
            })
            .times(1)
            .returning(|_, _| Ok(()));
        repo.expect_update_pricing().times(0);
        repo.expect_write_outbox()
            .withf(|_, e| {
                matches!(e, DomainEvent::BookingCancelled(c) if c.reason == REASON_BOOKING_QUARANTINED)
            })
            .times(1)
            .returning(|_, _| Ok(()));

        let processed = holding_for_ten_minutes(&journal, repo)
            .execute(&ev)
            .await
            .unwrap();

        assert!(!processed);
    }
}
