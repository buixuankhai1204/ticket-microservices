use std::sync::Arc;

use chrono::{DateTime, Utc};
use uuid::Uuid;

use crate::domain::{
    Membership, StarRedemption, StarRedemptionStatus, StarTransaction, StarTransactionKind,
    UserError,
};
use crate::platform::port::{MembershipRepository, Transactor, Tx};
use crate::usecase::earn_stars::StarOutcome;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WithdrawRedemptionInput {
    pub event_id: Uuid,
    pub request_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
}

pub(crate) async fn refund_redemption(
    repository: &dyn MembershipRepository,
    tx: &mut Tx,
    member: &mut Membership,
    redemption: &StarRedemption,
    ticketed_event_id: Option<Uuid>,
    now: DateTime<Utc>,
) -> Result<(), UserError> {
    let stars = redemption.stars.unwrap_or(0);
    member.refund(stars);
    repository
        .save_redemption(
            tx,
            &StarRedemption {
                stars: None,
                status: StarRedemptionStatus::Released,
                ..redemption.clone()
            },
        )
        .await?;
    repository
        .record_transaction(
            tx,
            &StarTransaction::new(
                redemption.user_id,
                redemption.booking_id,
                ticketed_event_id,
                StarTransactionKind::Refunded,
                stars,
                now,
            ),
        )
        .await
}

pub struct WithdrawRedemptionUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
}

impl WithdrawRedemptionUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        membership_repository: Arc<dyn MembershipRepository>,
    ) -> Self {
        Self {
            db,
            membership_repository,
        }
    }

    pub async fn execute(&self, input: WithdrawRedemptionInput) -> Result<StarOutcome, UserError> {
        let now = Utc::now();
        let mut tx = self.db.begin().await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, input.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(StarOutcome::Duplicate);
        }

        let mut member = self
            .membership_repository
            .lock_member(&mut tx, input.user_id)
            .await?;

        let recorded = self
            .membership_repository
            .find_redemption(&mut tx, input.request_id)
            .await?;
        if recorded.as_ref().is_some_and(|recorded| {
            recorded.user_id != input.user_id || recorded.booking_id != input.booking_id
        }) {
            return Err(UserError::BookingMismatch);
        }

        let outcome = match recorded {
            Some(recorded) if recorded.status == StarRedemptionStatus::Redeemed => {
                refund_redemption(
                    self.membership_repository.as_ref(),
                    &mut tx,
                    &mut member,
                    &recorded,
                    None,
                    now,
                )
                .await?;
                self.membership_repository
                    .save_member(&mut tx, &member)
                    .await?;
                StarOutcome::Applied
            }
            Some(recorded) if recorded.status == StarRedemptionStatus::Released => {
                StarOutcome::Unchanged
            }
            _ => {
                self.membership_repository
                    .save_redemption(
                        &mut tx,
                        &StarRedemption {
                            request_id: input.request_id,
                            booking_id: input.booking_id,
                            user_id: input.user_id,
                            stars: None,
                            status: StarRedemptionStatus::Released,
                        },
                    )
                    .await?;
                StarOutcome::Unchanged
            }
        };
        tx.commit().await?;
        Ok(outcome)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::MockMembershipRepository;

    struct Run {
        result: Result<StarOutcome, UserError>,
        log: CallLog,
        members: Captured<Membership>,
        redemptions: Captured<StarRedemption>,
        transactions: Captured<StarTransaction>,
    }

    fn input() -> WithdrawRedemptionInput {
        WithdrawRedemptionInput {
            event_id: Uuid::new_v4(),
            request_id: Uuid::new_v4(),
            booking_id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
        }
    }

    async fn run(
        duplicate: bool,
        recorded: Option<(StarRedemptionStatus, Option<i64>, bool)>,
        input: &WithdrawRedemptionInput,
    ) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let (members, redemptions, transactions) = (
            Captured::default(),
            Captured::default(),
            Captured::default(),
        );
        let mut repository = MockMembershipRepository::new();
        let l = log.clone();
        repository.expect_claim_event().returning(move |_, _| {
            l.note("claim_event");
            Ok(!duplicate)
        });
        let l = log.clone();
        repository
            .expect_lock_member()
            .returning(move |_, user_id| {
                l.note("lock_member");
                Ok(Membership {
                    user_id,
                    balance: 5,
                    qualifying_stars: 60,
                })
            });
        let (l, request_id, booking_id, user_id) = (
            log.clone(),
            input.request_id,
            input.booking_id,
            input.user_id,
        );
        repository.expect_find_redemption().returning(move |_, _| {
            l.note("find_redemption");
            Ok(recorded.map(|(status, stars, other_user)| StarRedemption {
                request_id,
                booking_id,
                user_id: if other_user { Uuid::new_v4() } else { user_id },
                stars,
                status,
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

        let result = WithdrawRedemptionUseCase::new(db.transactor(), Arc::new(repository))
            .execute(input.clone())
            .await;
        Run {
            result,
            log,
            members,
            redemptions,
            transactions,
        }
    }

    #[tokio::test]
    async fn a_withdrawal_returns_the_redeemed_stars_and_releases_the_redemption_in_one_transaction(
    ) {
        let input = input();

        let run = run(
            false,
            Some((StarRedemptionStatus::Redeemed, Some(20), false)),
            &input,
        )
        .await;

        assert_eq!(run.result.as_ref().unwrap(), &StarOutcome::Applied);
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "claim_event",
                "lock_member",
                "find_redemption",
                "save_redemption",
                "record_transaction",
                "save_member",
                "commit"
            ]
        );
        let member = run.members.only();
        assert_eq!((member.balance, member.qualifying_stars), (25, 60));
        let redemption = run.redemptions.only();
        assert_eq!(
            (redemption.request_id, redemption.stars, redemption.status),
            (input.request_id, None, StarRedemptionStatus::Released)
        );
        let transaction = run.transactions.only();
        assert_eq!(
            (transaction.kind, transaction.stars, transaction.booking_id),
            (StarTransactionKind::Refunded, 20, input.booking_id)
        );
    }

    #[tokio::test]
    async fn a_withdrawal_with_nothing_to_refund_changes_no_stars_and_marks_the_request_released() {
        let input = input();

        let never_seen = run(false, None, &input).await;
        let rejected = run(
            false,
            Some((StarRedemptionStatus::Rejected, Some(20), false)),
            &input,
        )
        .await;
        let already_released = run(
            false,
            Some((StarRedemptionStatus::Released, None, false)),
            &input,
        )
        .await;
        let redelivered = run(true, None, &input).await;

        for run in [&never_seen, &rejected] {
            let marker = run.redemptions.only();
            assert_eq!(
                (marker.request_id, marker.stars, marker.status),
                (input.request_id, None, StarRedemptionStatus::Released)
            );
        }
        assert!(already_released.redemptions.all().is_empty());
        assert_eq!(redelivered.log.calls(), ["begin", "claim_event", "commit"]);
        for run in [never_seen, rejected, already_released, redelivered] {
            assert_ne!(run.result.as_ref().unwrap(), &StarOutcome::Applied);
            assert!(run.members.all().is_empty());
            assert!(run.transactions.all().is_empty());
            assert!(run.log.committed());
        }
    }

    #[tokio::test]
    async fn a_redemption_recorded_for_another_user_is_refused_and_nothing_is_written() {
        let run = run(
            false,
            Some((StarRedemptionStatus::Redeemed, Some(20), true)),
            &input(),
        )
        .await;

        assert!(matches!(run.result, Err(UserError::BookingMismatch)));
        assert_eq!(
            run.log.calls(),
            ["begin", "claim_event", "lock_member", "find_redemption"]
        );
        assert!(run.members.all().is_empty());
        assert!(run.redemptions.all().is_empty());
        assert!(run.transactions.all().is_empty());
    }
}
