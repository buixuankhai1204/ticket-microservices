use std::sync::Arc;

use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::domain::{
    DomainEvent, Membership, MembershipBookingStatus, RejectionReason, StarRedemption,
    StarRedemptionRejected, StarRedemptionStatus, StarTransaction, StarTransactionKind,
    StarsRedeemed, UserError,
};
use crate::platform::port::{MembershipRepository, Transactor, Tx};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RedeemStarsInput {
    pub event_id: Uuid,
    pub request_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub stars: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RedeemOutcome {
    Redeemed,
    Rejected(RejectionReason),
    Duplicate,
    Unchanged,
}

pub struct RedeemStarsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
}

impl RedeemStarsUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        membership_repository: Arc<dyn MembershipRepository>,
    ) -> Self {
        Self {
            db,
            membership_repository,
        }
    }

    pub async fn execute(&self, input: RedeemStarsInput) -> Result<RedeemOutcome, UserError> {
        let now = Utc::now();
        let mut tx = self.db.begin().await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, input.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(RedeemOutcome::Duplicate);
        }

        let mut member = self
            .membership_repository
            .find_member_for_update(&mut tx, input.user_id)
            .await?
            .unwrap_or_else(|| Membership::new(input.user_id));

        if self
            .membership_repository
            .find_redemption(&mut tx, input.request_id)
            .await?
            .is_some()
        {
            tx.commit().await?;
            return Ok(RedeemOutcome::Unchanged);
        }

        let recorded = self
            .membership_repository
            .find_booking(&mut tx, input.booking_id)
            .await?;
        if recorded
            .as_ref()
            .is_some_and(|recorded| recorded.user_id != input.user_id)
        {
            return Err(UserError::BookingMismatch);
        }
        if recorded.is_some_and(|recorded| {
            matches!(
                recorded.status,
                MembershipBookingStatus::Confirmed | MembershipBookingStatus::Cancelled
            )
        }) {
            return self
                .reject(tx, &input, RejectionReason::BookingClosed, now)
                .await;
        }

        if self
            .membership_repository
            .find_redeemed_for_booking(&mut tx, input.booking_id)
            .await?
            .is_some()
        {
            return self
                .reject(tx, &input, RejectionReason::AlreadyRedeemed, now)
                .await;
        }

        let discount_percent = match member.redeem(input.stars) {
            Ok(percent) => percent,
            Err(rejection) => return self.reject(tx, &input, rejection.into(), now).await,
        };

        self.membership_repository
            .save_member(&mut tx, &member)
            .await?;
        self.membership_repository
            .save_redemption(&mut tx, &redemption(&input, StarRedemptionStatus::Redeemed))
            .await?;
        self.membership_repository
            .record_transaction(
                &mut tx,
                &StarTransaction::new(
                    input.user_id,
                    input.booking_id,
                    Some(input.ticketed_event_id),
                    StarTransactionKind::Redeemed,
                    -input.stars,
                    now,
                ),
            )
            .await?;
        self.membership_repository
            .write_outbox(
                &mut tx,
                &DomainEvent::StarsRedeemed(StarsRedeemed::new(
                    input.booking_id,
                    input.user_id,
                    input.request_id,
                    input.stars,
                    discount_percent,
                    now,
                )),
            )
            .await?;
        tx.commit().await?;
        Ok(RedeemOutcome::Redeemed)
    }

    async fn reject(
        &self,
        mut tx: Tx,
        input: &RedeemStarsInput,
        reason: RejectionReason,
        now: DateTime<Utc>,
    ) -> Result<RedeemOutcome, UserError> {
        self.membership_repository
            .save_redemption(&mut tx, &redemption(input, StarRedemptionStatus::Rejected))
            .await?;
        self.membership_repository
            .write_outbox(
                &mut tx,
                &DomainEvent::StarRedemptionRejected(StarRedemptionRejected::new(
                    input.booking_id,
                    input.user_id,
                    input.request_id,
                    input.stars,
                    reason,
                    now,
                )),
            )
            .await?;
        tx.commit().await?;
        Ok(RedeemOutcome::Rejected(reason))
    }
}

fn redemption(input: &RedeemStarsInput, status: StarRedemptionStatus) -> StarRedemption {
    StarRedemption {
        request_id: input.request_id,
        booking_id: input.booking_id,
        user_id: input.user_id,
        stars: Some(input.stars),
        status,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::MembershipBooking;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::MockMembershipRepository;

    #[derive(Clone, Copy)]
    struct Scripted {
        duplicate: bool,
        member: Option<(i64, i64)>,
        redemption: Option<StarRedemptionStatus>,
        booking: Option<MembershipBookingStatus>,
        booking_of_another_user: bool,
        redeemed_for_booking: bool,
    }

    impl Default for Scripted {
        fn default() -> Self {
            Self {
                duplicate: false,
                member: Some((100, 0)),
                redemption: None,
                booking: None,
                booking_of_another_user: false,
                redeemed_for_booking: false,
            }
        }
    }

    struct Run {
        result: Result<RedeemOutcome, UserError>,
        log: CallLog,
        members: Captured<Membership>,
        redemptions: Captured<StarRedemption>,
        transactions: Captured<StarTransaction>,
        events: Captured<DomainEvent>,
    }

    fn input(stars: i64) -> RedeemStarsInput {
        RedeemStarsInput {
            event_id: Uuid::new_v4(),
            request_id: Uuid::new_v4(),
            booking_id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            stars,
        }
    }

    fn member(balance: i64, qualifying_stars: i64) -> Scripted {
        Scripted {
            member: Some((balance, qualifying_stars)),
            ..Scripted::default()
        }
    }

    fn booking(status: MembershipBookingStatus) -> Scripted {
        Scripted {
            booking: Some(status),
            ..Scripted::default()
        }
    }

    async fn run(script: Scripted, input: &RedeemStarsInput) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let (members, redemptions, transactions, events) = (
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
        let (l, user_id) = (log.clone(), input.user_id);
        repository
            .expect_find_member_for_update()
            .returning(move |_, _| {
                l.note("find_member_for_update");
                Ok(script.member.map(|(balance, qualifying_stars)| Membership {
                    user_id,
                    balance,
                    qualifying_stars,
                }))
            });
        let (l, request_id, booking_id) = (log.clone(), input.request_id, input.booking_id);
        repository.expect_find_redemption().returning(move |_, _| {
            l.note("find_redemption");
            Ok(script.redemption.map(|status| StarRedemption {
                request_id,
                booking_id,
                user_id,
                stars: None,
                status,
            }))
        });
        let (l, ticketed_event_id) = (log.clone(), input.ticketed_event_id);
        repository.expect_find_booking().returning(move |_, _| {
            l.note("find_booking");
            Ok(script.booking.map(|status| MembershipBooking {
                booking_id,
                user_id: if script.booking_of_another_user {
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
            .expect_find_redeemed_for_booking()
            .returning(move |_, _| {
                l.note("find_redeemed_for_booking");
                Ok(script.redeemed_for_booking.then(|| StarRedemption {
                    request_id: Uuid::new_v4(),
                    booking_id,
                    user_id,
                    stars: Some(10),
                    status: StarRedemptionStatus::Redeemed,
                }))
            });
        let (l, captured) = (log.clone(), members.clone());
        repository.expect_save_member().returning(move |_, m| {
            l.note("save_member");
            captured.push(m.clone());
            Ok(())
        });
        let (l, captured) = (log.clone(), redemptions.clone());
        repository.expect_save_redemption().returning(move |_, r| {
            l.note("save_redemption");
            captured.push(r.clone());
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
        let (l, captured) = (log.clone(), events.clone());
        repository.expect_write_outbox().returning(move |_, e| {
            l.note("write_outbox");
            captured.push(e.clone());
            Ok(())
        });

        let result = RedeemStarsUseCase::new(db.transactor(), Arc::new(repository))
            .execute(input.clone())
            .await;
        Run {
            result,
            log,
            members,
            redemptions,
            transactions,
            events,
        }
    }

    #[tokio::test]
    async fn a_valid_request_spends_the_stars_records_them_and_answers_in_one_transaction() {
        let input = input(20);

        let run = run(Scripted::default(), &input).await;

        assert_eq!(run.result.as_ref().unwrap(), &RedeemOutcome::Redeemed);
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "claim_event",
                "find_member_for_update",
                "find_redemption",
                "find_booking",
                "find_redeemed_for_booking",
                "save_member",
                "save_redemption",
                "record_transaction",
                "write_outbox",
                "commit"
            ]
        );
        assert_eq!(run.members.only().balance, 80);
        let redemption = run.redemptions.only();
        assert_eq!(
            (redemption.request_id, redemption.stars, redemption.status),
            (input.request_id, Some(20), StarRedemptionStatus::Redeemed)
        );
        let transaction = run.transactions.only();
        assert_eq!(
            (transaction.kind, transaction.stars, transaction.booking_id),
            (StarTransactionKind::Redeemed, -20, input.booking_id)
        );
        match run.events.only() {
            DomainEvent::StarsRedeemed(event) => assert_eq!(
                (
                    event.request_id,
                    event.booking_id,
                    event.stars,
                    event.discount_percent
                ),
                (input.request_id, input.booking_id, 20, 10)
            ),
            other => panic!("unexpected event {other:?}"),
        }
    }

    #[tokio::test]
    async fn every_rejection_reason_deducts_nothing_and_is_answered_with_its_reason() {
        use MembershipBookingStatus::{Cancelled, Confirmed};
        use RejectionReason::*;

        let cases = [
            (InvalidAmount, 15, Scripted::default()),
            (TierLimit, 30, Scripted::default()),
            (InsufficientStars, 20, member(10, 0)),
            (
                InsufficientStars,
                10,
                Scripted {
                    member: None,
                    ..Scripted::default()
                },
            ),
            (BookingClosed, 20, booking(Confirmed)),
            (BookingClosed, 20, booking(Cancelled)),
            (
                AlreadyRedeemed,
                20,
                Scripted {
                    redeemed_for_booking: true,
                    ..Scripted::default()
                },
            ),
        ];

        for (reason, stars, script) in cases {
            let input = input(stars);

            let run = run(script, &input).await;

            assert_eq!(
                run.result.as_ref().unwrap(),
                &RedeemOutcome::Rejected(reason),
                "{reason:?}"
            );
            let calls = run.log.calls();
            assert_eq!(
                calls[calls.len() - 3..],
                ["save_redemption", "write_outbox", "commit"],
                "{reason:?}"
            );
            assert!(run.members.all().is_empty(), "{reason:?}");
            assert!(run.transactions.all().is_empty(), "{reason:?}");
            let redemption = run.redemptions.only();
            assert_eq!(
                (redemption.stars, redemption.status),
                (Some(stars), StarRedemptionStatus::Rejected)
            );
            match run.events.only() {
                DomainEvent::StarRedemptionRejected(event) => assert_eq!(
                    (event.reason, event.stars, event.request_id),
                    (reason, stars, input.request_id)
                ),
                other => panic!("unexpected event {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn a_redelivery_or_an_already_recorded_request_changes_nothing() {
        let redelivered = run(
            Scripted {
                duplicate: true,
                ..Scripted::default()
            },
            &input(20),
        )
        .await;

        assert_eq!(redelivered.result.unwrap(), RedeemOutcome::Duplicate);
        assert_eq!(redelivered.log.calls(), ["begin", "claim_event", "commit"]);

        for status in [
            StarRedemptionStatus::Redeemed,
            StarRedemptionStatus::Rejected,
            StarRedemptionStatus::Released,
        ] {
            let recorded = run(
                Scripted {
                    redemption: Some(status),
                    booking: Some(MembershipBookingStatus::Cancelled),
                    ..Scripted::default()
                },
                &input(20),
            )
            .await;

            assert_eq!(recorded.result.unwrap(), RedeemOutcome::Unchanged);
            assert_eq!(
                recorded.log.calls(),
                [
                    "begin",
                    "claim_event",
                    "find_member_for_update",
                    "find_redemption",
                    "commit"
                ],
                "{status:?}"
            );
            assert!(recorded.redemptions.all().is_empty());
            assert!(recorded.events.all().is_empty());
        }
    }

    #[tokio::test]
    async fn a_booking_recorded_for_another_user_is_refused_and_nothing_is_written() {
        let run = run(
            Scripted {
                booking: Some(MembershipBookingStatus::Confirmed),
                booking_of_another_user: true,
                ..Scripted::default()
            },
            &input(20),
        )
        .await;

        assert!(matches!(run.result, Err(UserError::BookingMismatch)));
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "claim_event",
                "find_member_for_update",
                "find_redemption",
                "find_booking"
            ]
        );
        assert!(run.redemptions.all().is_empty());
        assert!(run.events.all().is_empty());
    }
}
