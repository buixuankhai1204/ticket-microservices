use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use crate::domain::{
    MembershipBooking, MembershipBookingStatus, StarTransaction, StarTransactionKind, UserError,
    STARS_PER_EVENT,
};
use crate::platform::port::{EmailNotificationRepository, MembershipRepository, Transactor};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BookingStarEvent {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
}

impl BookingStarEvent {
    pub fn describes(&self, recorded: &MembershipBooking) -> bool {
        recorded.user_id == self.user_id && recorded.ticketed_event_id == self.ticketed_event_id
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StarOutcome {
    Applied,
    Unchanged,
    Duplicate,
}

pub struct EarnStarsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
    email_repository: Arc<dyn EmailNotificationRepository>,
}

impl EarnStarsUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        membership_repository: Arc<dyn MembershipRepository>,
        email_repository: Arc<dyn EmailNotificationRepository>,
    ) -> Self {
        Self {
            db,
            membership_repository,
            email_repository,
        }
    }

    pub async fn execute(&self, event: BookingStarEvent) -> Result<StarOutcome, UserError> {
        let now = Utc::now();
        let mut tx = self.db.begin().await?;
        self.email_repository.bound_lock_wait(&mut tx).await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, event.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(StarOutcome::Duplicate);
        }

        let mut member = self
            .membership_repository
            .lock_member(&mut tx, event.user_id)
            .await?;

        self.email_repository
            .lock_event(&mut tx, event.ticketed_event_id)
            .await?;

        if let Some(recorded) = self
            .membership_repository
            .find_booking(&mut tx, event.booking_id)
            .await?
        {
            if !event.describes(&recorded) {
                return Err(UserError::BookingMismatch);
            }
            tx.commit().await?;
            return Ok(StarOutcome::Unchanged);
        }

        let joined_before = self
            .membership_repository
            .has_confirmed_booking(&mut tx, event.user_id, event.ticketed_event_id)
            .await?;
        self.membership_repository
            .save_booking(
                &mut tx,
                &MembershipBooking {
                    booking_id: event.booking_id,
                    user_id: event.user_id,
                    ticketed_event_id: event.ticketed_event_id,
                    status: MembershipBookingStatus::Confirmed,
                },
            )
            .await?;

        if joined_before {
            tx.commit().await?;
            return Ok(StarOutcome::Unchanged);
        }

        self.email_repository
            .queue_latest_reschedule_for_holder(
                &mut tx,
                event.ticketed_event_id,
                event.user_id,
                now,
            )
            .await?;

        member.earn();
        self.membership_repository
            .save_member(&mut tx, &member)
            .await?;
        self.membership_repository
            .record_transaction(
                &mut tx,
                &StarTransaction::new(
                    event.user_id,
                    event.booking_id,
                    Some(event.ticketed_event_id),
                    StarTransactionKind::Earned,
                    STARS_PER_EVENT,
                    now,
                ),
            )
            .await?;
        tx.commit().await?;
        Ok(StarOutcome::Applied)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::Membership;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::{MockEmailNotificationRepository, MockMembershipRepository};

    #[derive(Default)]
    struct Scripted {
        duplicate: bool,
        recorded: Option<MembershipBookingStatus>,
        joined_before: bool,
        fail_save_member: bool,
        recorded_for_another_user: bool,
    }

    struct Run {
        result: Result<StarOutcome, UserError>,
        log: CallLog,
        members: Captured<Membership>,
        bookings: Captured<MembershipBooking>,
        transactions: Captured<StarTransaction>,
        queued_for: Captured<(Uuid, Uuid)>,
    }

    fn event() -> BookingStarEvent {
        BookingStarEvent {
            event_id: Uuid::new_v4(),
            booking_id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
        }
    }

    async fn run(script: Scripted, event: &BookingStarEvent) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let (members, bookings, transactions) = (
            Captured::default(),
            Captured::default(),
            Captured::default(),
        );
        let mut repository = MockMembershipRepository::new();
        let l = log.clone();
        repository.expect_claim_event().returning(move |_, _| {
            l.note("claim_event");
            Ok(!script.duplicate)
        });
        let l = log.clone();
        repository
            .expect_lock_member()
            .returning(move |_, user_id| {
                l.note("lock_member");
                Ok(Membership::new(user_id))
            });
        let (l, user_id, ticketed_event_id, booking_id) = (
            log.clone(),
            event.user_id,
            event.ticketed_event_id,
            event.booking_id,
        );
        repository.expect_find_booking().returning(move |_, _| {
            l.note("find_booking");
            Ok(script.recorded.map(|status| MembershipBooking {
                booking_id,
                user_id: if script.recorded_for_another_user {
                    Uuid::new_v4()
                } else {
                    user_id
                },
                ticketed_event_id,
                status,
            }))
        });
        let l = log.clone();
        repository
            .expect_has_confirmed_booking()
            .returning(move |_, _, _| {
                l.note("has_confirmed_booking");
                Ok(script.joined_before)
            });
        let (l, captured) = (log.clone(), bookings.clone());
        repository.expect_save_booking().returning(move |_, b| {
            l.note("save_booking");
            captured.push(b.clone());
            Ok(())
        });
        let (l, captured) = (log.clone(), members.clone());
        repository.expect_save_member().returning(move |_, m| {
            l.note("save_member");
            captured.push(m.clone());
            if script.fail_save_member {
                Err(UserError::repository("deadlock detected"))
            } else {
                Ok(())
            }
        });
        let (l, captured) = (log.clone(), transactions.clone());
        repository
            .expect_record_transaction()
            .returning(move |_, t| {
                l.note("record_transaction");
                captured.push(t.clone());
                Ok(())
            });

        let mut emails = MockEmailNotificationRepository::new();
        let l = log.clone();
        emails.expect_bound_lock_wait().returning(move |_| {
            l.note("bound_lock_wait");
            Ok(())
        });
        let l = log.clone();
        emails.expect_lock_event().returning(move |_, _| {
            l.note("lock_event");
            Ok(())
        });
        let queued_for = Captured::default();
        let (l, captured) = (log.clone(), queued_for.clone());
        emails
            .expect_queue_latest_reschedule_for_holder()
            .returning(move |_, ticketed_event_id, user_id, _| {
                l.note("queue_latest_reschedule_for_holder");
                captured.push((ticketed_event_id, user_id));
                Ok(1)
            });

        let result = EarnStarsUseCase::new(db.transactor(), Arc::new(repository), Arc::new(emails))
            .execute(event.clone())
            .await;
        Run {
            result,
            log,
            members,
            bookings,
            transactions,
            queued_for,
        }
    }

    #[tokio::test]
    async fn a_confirmed_booking_locks_its_ticketed_event_before_reading_or_writing_the_booking() {
        let run = run(Scripted::default(), &event()).await;

        let calls = run.log.calls();
        let position = |call: &str| calls.iter().position(|c| c == call).unwrap();
        assert!(position("lock_member") < position("lock_event"));
        assert!(position("lock_event") < position("find_booking"));
        assert!(position("lock_event") < position("save_booking"));
    }

    #[tokio::test]
    async fn the_first_confirmed_booking_of_an_event_earns_ten_stars_after_the_member_is_locked() {
        let event = event();

        let run = run(Scripted::default(), &event).await;

        assert_eq!(run.result.as_ref().unwrap(), &StarOutcome::Applied);
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "bound_lock_wait",
                "claim_event",
                "lock_member",
                "lock_event",
                "find_booking",
                "has_confirmed_booking",
                "save_booking",
                "queue_latest_reschedule_for_holder",
                "save_member",
                "record_transaction",
                "commit"
            ]
        );
        let member = run.members.only();
        assert_eq!((member.balance, member.qualifying_stars), (10, 10));
        let booking = run.bookings.only();
        assert_eq!(booking.status, MembershipBookingStatus::Confirmed);
        let transaction = run.transactions.only();
        assert_eq!(
            (
                transaction.kind,
                transaction.stars,
                transaction.booking_id,
                transaction.ticketed_event_id
            ),
            (
                StarTransactionKind::Earned,
                10,
                event.booking_id,
                Some(event.ticketed_event_id)
            )
        );
    }

    #[tokio::test]
    async fn a_new_holder_is_queued_the_latest_reschedule_notice_and_a_second_booking_is_not() {
        let event = event();

        let new_holder = run(Scripted::default(), &event).await;
        let second = run(
            Scripted {
                joined_before: true,
                ..Scripted::default()
            },
            &event,
        )
        .await;

        assert_eq!(
            new_holder.queued_for.only(),
            (event.ticketed_event_id, event.user_id)
        );
        assert!(second.queued_for.all().is_empty());
    }

    #[tokio::test]
    async fn a_second_booking_a_cancelled_booking_and_a_redelivery_earn_nothing() {
        let event = event();

        let second = run(
            Scripted {
                joined_before: true,
                ..Scripted::default()
            },
            &event,
        )
        .await;
        let cancelled = run(
            Scripted {
                recorded: Some(MembershipBookingStatus::Cancelled),
                ..Scripted::default()
            },
            &event,
        )
        .await;
        let redelivered = run(
            Scripted {
                duplicate: true,
                ..Scripted::default()
            },
            &event,
        )
        .await;

        assert_eq!(second.result.as_ref().unwrap(), &StarOutcome::Unchanged);
        assert_eq!(second.bookings.all().len(), 1);
        assert!(second.members.all().is_empty());
        assert_eq!(cancelled.result.as_ref().unwrap(), &StarOutcome::Unchanged);
        assert!(cancelled.bookings.all().is_empty());
        assert!(cancelled.members.all().is_empty());
        assert_eq!(
            redelivered.result.as_ref().unwrap(),
            &StarOutcome::Duplicate
        );
        assert_eq!(
            redelivered.log.calls(),
            ["begin", "bound_lock_wait", "claim_event", "commit"]
        );
        for run in [second, cancelled, redelivered] {
            assert!(run.transactions.all().is_empty());
            assert!(run.log.committed());
        }
    }

    #[tokio::test]
    async fn a_booking_recorded_for_another_user_is_refused_and_nothing_is_written() {
        let run = run(
            Scripted {
                recorded: Some(MembershipBookingStatus::Confirmed),
                recorded_for_another_user: true,
                ..Scripted::default()
            },
            &event(),
        )
        .await;

        assert!(matches!(run.result, Err(UserError::BookingMismatch)));
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "bound_lock_wait",
                "claim_event",
                "lock_member",
                "lock_event",
                "find_booking"
            ]
        );
        assert!(run.bookings.all().is_empty());
        assert!(run.members.all().is_empty());
        assert!(run.transactions.all().is_empty());
    }

    #[tokio::test]
    async fn a_failed_write_commits_nothing_and_keeps_its_error() {
        let run = run(
            Scripted {
                fail_save_member: true,
                ..Scripted::default()
            },
            &event(),
        )
        .await;

        assert!(matches!(run.result, Err(UserError::Repository { .. })));
        assert!(!run.log.committed());
        assert!(run.transactions.all().is_empty());
    }
}
