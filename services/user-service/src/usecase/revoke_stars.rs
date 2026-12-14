use std::sync::Arc;

use chrono::Utc;

use crate::domain::{
    MembershipBooking, MembershipBookingStatus, StarTransaction, StarTransactionKind, UserError,
    STARS_PER_EVENT,
};
use crate::platform::port::{EmailNotificationRepository, MembershipRepository, Transactor};
use crate::usecase::earn_stars::{BookingStarEvent, StarOutcome};
use crate::usecase::withdraw_redemption::refund_redemption;

pub struct RevokeStarsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
    email_repository: Arc<dyn EmailNotificationRepository>,
}

impl RevokeStarsUseCase {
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

        let recorded = self
            .membership_repository
            .find_booking(&mut tx, event.booking_id)
            .await?;
        if recorded
            .as_ref()
            .is_some_and(|recorded| !event.describes(recorded))
        {
            return Err(UserError::BookingMismatch);
        }
        if matches!(
            recorded,
            Some(MembershipBooking {
                status: MembershipBookingStatus::Cancelled,
                ..
            })
        ) {
            tx.commit().await?;
            return Ok(StarOutcome::Unchanged);
        }

        self.membership_repository
            .save_booking(
                &mut tx,
                &MembershipBooking {
                    booking_id: event.booking_id,
                    user_id: event.user_id,
                    ticketed_event_id: event.ticketed_event_id,
                    status: MembershipBookingStatus::Cancelled,
                },
            )
            .await?;

        let redeemed = self
            .membership_repository
            .find_redeemed_for_booking(&mut tx, event.booking_id)
            .await?;
        if redeemed
            .as_ref()
            .is_some_and(|redeemed| redeemed.user_id != event.user_id)
        {
            return Err(UserError::BookingMismatch);
        }
        if let Some(redeemed) = &redeemed {
            refund_redemption(
                self.membership_repository.as_ref(),
                &mut tx,
                &mut member,
                redeemed,
                Some(event.ticketed_event_id),
                now,
            )
            .await?;
        }

        let was_confirmed = recorded.is_some();
        let revokes = was_confirmed
            && !self
                .membership_repository
                .has_confirmed_booking(&mut tx, event.user_id, event.ticketed_event_id)
                .await?;
        if revokes {
            self.email_repository
                .withdraw_pending_for_user_event(&mut tx, event.ticketed_event_id, event.user_id)
                .await?;
            member.revoke();
            self.membership_repository
                .record_transaction(
                    &mut tx,
                    &StarTransaction::new(
                        event.user_id,
                        event.booking_id,
                        Some(event.ticketed_event_id),
                        StarTransactionKind::Revoked,
                        -STARS_PER_EVENT,
                        now,
                    ),
                )
                .await?;
        }
        if redeemed.is_none() && !revokes {
            tx.commit().await?;
            return Ok(StarOutcome::Unchanged);
        }

        self.membership_repository
            .save_member(&mut tx, &member)
            .await?;
        tx.commit().await?;
        Ok(StarOutcome::Applied)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::{Membership, StarRedemption, StarRedemptionStatus};
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::{MockEmailNotificationRepository, MockMembershipRepository};
    use uuid::Uuid;

    struct Scripted {
        duplicate: bool,
        recorded: Option<MembershipBookingStatus>,
        other_confirmed: bool,
        balance: i64,
        qualifying_stars: i64,
        recorded_for_another_user: bool,
        redeemed: Option<(i64, bool)>,
    }

    impl Default for Scripted {
        fn default() -> Self {
            Self {
                duplicate: false,
                recorded: Some(MembershipBookingStatus::Confirmed),
                other_confirmed: false,
                balance: 10,
                qualifying_stars: 10,
                recorded_for_another_user: false,
                redeemed: None,
            }
        }
    }

    struct Run {
        result: Result<StarOutcome, UserError>,
        log: CallLog,
        members: Captured<Membership>,
        bookings: Captured<MembershipBooking>,
        redemptions: Captured<StarRedemption>,
        transactions: Captured<StarTransaction>,
        withdrawn_for: Captured<(Uuid, Uuid)>,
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
        let (members, bookings, redemptions, transactions) = (
            Captured::default(),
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
                Ok(Membership {
                    user_id,
                    balance: script.balance,
                    qualifying_stars: script.qualifying_stars,
                })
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
                Ok(script.other_confirmed)
            });
        let (l, request_id) = (log.clone(), Uuid::new_v4());
        repository
            .expect_find_redeemed_for_booking()
            .returning(move |_, _| {
                l.note("find_redeemed_for_booking");
                Ok(script.redeemed.map(|(stars, other_user)| StarRedemption {
                    request_id,
                    booking_id,
                    user_id: if other_user { Uuid::new_v4() } else { user_id },
                    stars: Some(stars),
                    status: StarRedemptionStatus::Redeemed,
                }))
            });
        let (l, captured) = (log.clone(), redemptions.clone());
        repository.expect_save_redemption().returning(move |_, r| {
            l.note("save_redemption");
            captured.push(r.clone());
            Ok(())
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
            Ok(())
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
        let withdrawn_for = Captured::default();
        let (l, captured) = (log.clone(), withdrawn_for.clone());
        emails.expect_withdraw_pending_for_user_event().returning(
            move |_, ticketed_event_id, user_id| {
                l.note("withdraw_pending_for_user_event");
                captured.push((ticketed_event_id, user_id));
                Ok(1)
            },
        );

        let result =
            RevokeStarsUseCase::new(db.transactor(), Arc::new(repository), Arc::new(emails))
                .execute(event.clone())
                .await;
        Run {
            result,
            log,
            members,
            bookings,
            redemptions,
            transactions,
            withdrawn_for,
        }
    }

    #[tokio::test]
    async fn a_cancelled_booking_locks_its_ticketed_event_before_reading_or_writing_the_booking() {
        let run = run(Scripted::default(), &event()).await;

        let calls = run.log.calls();
        let position = |call: &str| calls.iter().position(|c| c == call).unwrap();
        assert!(position("lock_member") < position("lock_event"));
        assert!(position("lock_event") < position("find_booking"));
        assert!(position("lock_event") < position("save_booking"));
    }

    #[tokio::test]
    async fn cancelling_the_last_confirmed_booking_takes_ten_stars_even_when_they_were_spent() {
        let event = event();

        let run = run(
            Scripted {
                balance: 0,
                qualifying_stars: 50,
                ..Scripted::default()
            },
            &event,
        )
        .await;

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
                "save_booking",
                "find_redeemed_for_booking",
                "has_confirmed_booking",
                "withdraw_pending_for_user_event",
                "record_transaction",
                "save_member",
                "commit"
            ]
        );
        let member = run.members.only();
        assert_eq!((member.balance, member.qualifying_stars), (-10, 40));
        assert_eq!(
            run.bookings.only().status,
            MembershipBookingStatus::Cancelled
        );
        let transaction = run.transactions.only();
        assert_eq!(
            (transaction.kind, transaction.stars),
            (StarTransactionKind::Revoked, -10)
        );
    }

    #[tokio::test]
    async fn a_holder_who_no_longer_holds_the_event_has_their_pending_notice_withdrawn() {
        let event = event();

        let last_booking = run(Scripted::default(), &event).await;
        let another_remains = run(
            Scripted {
                other_confirmed: true,
                ..Scripted::default()
            },
            &event,
        )
        .await;

        assert_eq!(
            last_booking.withdrawn_for.only(),
            (event.ticketed_event_id, event.user_id)
        );
        assert!(another_remains.withdrawn_for.all().is_empty());
    }

    #[tokio::test]
    async fn a_booking_recorded_for_another_user_is_refused_and_nothing_is_written() {
        let run = run(
            Scripted {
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
    async fn cancelling_a_booking_with_redeemed_stars_refunds_them_once_with_the_revoke() {
        let event = event();

        let held_only = run(
            Scripted {
                recorded: None,
                balance: 30,
                redeemed: Some((20, false)),
                ..Scripted::default()
            },
            &event,
        )
        .await;
        let confirmed = run(
            Scripted {
                balance: 30,
                qualifying_stars: 50,
                redeemed: Some((20, false)),
                ..Scripted::default()
            },
            &event,
        )
        .await;

        assert_eq!(held_only.result.as_ref().unwrap(), &StarOutcome::Applied);
        assert_eq!(
            held_only.log.calls(),
            [
                "begin",
                "bound_lock_wait",
                "claim_event",
                "lock_member",
                "lock_event",
                "find_booking",
                "save_booking",
                "find_redeemed_for_booking",
                "save_redemption",
                "record_transaction",
                "save_member",
                "commit"
            ]
        );
        let member = held_only.members.only();
        assert_eq!((member.balance, member.qualifying_stars), (50, 10));
        let redemption = held_only.redemptions.only();
        assert_eq!(
            (redemption.stars, redemption.status),
            (None, StarRedemptionStatus::Released)
        );
        let transaction = held_only.transactions.only();
        assert_eq!(
            (transaction.kind, transaction.stars, transaction.booking_id),
            (StarTransactionKind::Refunded, 20, event.booking_id)
        );

        let member = confirmed.members.only();
        assert_eq!((member.balance, member.qualifying_stars), (40, 40));
        let kinds: Vec<_> = confirmed
            .transactions
            .all()
            .iter()
            .map(|t| (t.kind, t.stars))
            .collect();
        assert_eq!(
            kinds,
            [
                (StarTransactionKind::Refunded, 20),
                (StarTransactionKind::Revoked, -10)
            ]
        );
    }

    #[tokio::test]
    async fn a_redemption_recorded_for_another_user_stops_the_cancellation_before_any_refund() {
        let run = run(
            Scripted {
                redeemed: Some((20, true)),
                ..Scripted::default()
            },
            &event(),
        )
        .await;

        assert!(matches!(run.result, Err(UserError::BookingMismatch)));
        assert!(run.members.all().is_empty());
        assert!(run.redemptions.all().is_empty());
        assert!(run.transactions.all().is_empty());
    }

    #[tokio::test]
    async fn other_cancellations_take_nothing_and_an_unseen_booking_is_recorded_as_cancelled() {
        let event = event();

        let another_remains = run(
            Scripted {
                other_confirmed: true,
                ..Scripted::default()
            },
            &event,
        )
        .await;
        let never_seen = run(
            Scripted {
                recorded: None,
                ..Scripted::default()
            },
            &event,
        )
        .await;
        let already_cancelled = run(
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

        assert_eq!(another_remains.bookings.all().len(), 1);
        assert_eq!(
            never_seen.bookings.only().status,
            MembershipBookingStatus::Cancelled
        );
        assert!(!never_seen
            .log
            .calls()
            .contains(&"has_confirmed_booking".to_string()));
        assert!(already_cancelled.bookings.all().is_empty());
        assert_eq!(
            redelivered.log.calls(),
            ["begin", "bound_lock_wait", "claim_event", "commit"]
        );
        for run in [another_remains, never_seen, already_cancelled, redelivered] {
            assert!(run.members.all().is_empty());
            assert!(run.transactions.all().is_empty());
            assert!(run.log.committed());
        }
    }
}
