use std::sync::Arc;

use crate::domain::{EventCancelled, UserError};
use crate::platform::port::{EmailNotificationRepository, MembershipRepository, Transactor};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WithdrawEmailsOutcome {
    Withdrawn { withdrawn: u64 },
    Duplicate,
}

pub struct WithdrawRescheduleEmailsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
    email_repository: Arc<dyn EmailNotificationRepository>,
}

impl WithdrawRescheduleEmailsUseCase {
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

    pub async fn execute(&self, event: EventCancelled) -> Result<WithdrawEmailsOutcome, UserError> {
        let mut tx = self.db.begin().await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, event.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(WithdrawEmailsOutcome::Duplicate);
        }

        self.email_repository
            .lock_event(&mut tx, event.ticketed_event_id)
            .await?;
        let withdrawn = self
            .email_repository
            .withdraw_pending_for_event(&mut tx, event.ticketed_event_id)
            .await?;
        self.email_repository
            .clear_reschedule(&mut tx, event.ticketed_event_id)
            .await?;
        tx.commit().await?;
        Ok(WithdrawEmailsOutcome::Withdrawn { withdrawn })
    }
}

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use uuid::Uuid;

    use super::*;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::{MockEmailNotificationRepository, MockMembershipRepository};

    struct Run {
        result: Result<WithdrawEmailsOutcome, UserError>,
        log: CallLog,
        locked: Captured<Uuid>,
        withdrawn_for: Captured<Uuid>,
    }

    fn event() -> EventCancelled {
        EventCancelled {
            event_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            reason: "venue unavailable".to_string(),
            cancelled_at: Utc::now(),
        }
    }

    async fn run(duplicate: bool, event: &EventCancelled) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let (locked, withdrawn_for) = (Captured::default(), Captured::default());

        let mut memberships = MockMembershipRepository::new();
        let l = log.clone();
        memberships.expect_claim_event().returning(move |_, _| {
            l.note("claim_event");
            Ok(!duplicate)
        });

        let mut emails = MockEmailNotificationRepository::new();
        let (l, captured) = (log.clone(), locked.clone());
        emails
            .expect_lock_event()
            .returning(move |_, ticketed_event_id| {
                l.note("lock_event");
                captured.push(ticketed_event_id);
                Ok(())
            });
        let (l, captured) = (log.clone(), withdrawn_for.clone());
        emails
            .expect_withdraw_pending_for_event()
            .returning(move |_, ticketed_event_id| {
                l.note("withdraw_pending_for_event");
                captured.push(ticketed_event_id);
                Ok(4)
            });

        let l = log.clone();
        emails.expect_clear_reschedule().returning(move |_, _| {
            l.note("clear_reschedule");
            Ok(())
        });

        let result = WithdrawRescheduleEmailsUseCase::new(
            db.transactor(),
            Arc::new(memberships),
            Arc::new(emails),
        )
        .execute(event.clone())
        .await;
        Run {
            result,
            log,
            locked,
            withdrawn_for,
        }
    }

    #[tokio::test]
    async fn a_cancel_claims_the_event_locks_the_ticketed_event_then_withdraws_in_one_transaction()
    {
        let event = event();

        let run = run(false, &event).await;

        assert_eq!(
            run.result.unwrap(),
            WithdrawEmailsOutcome::Withdrawn { withdrawn: 4 }
        );
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "claim_event",
                "lock_event",
                "withdraw_pending_for_event",
                "clear_reschedule",
                "commit"
            ]
        );
        assert_eq!(run.locked.only(), event.ticketed_event_id);
        assert_eq!(run.withdrawn_for.only(), event.ticketed_event_id);
    }

    #[tokio::test]
    async fn a_redelivered_cancel_commits_without_locking_or_withdrawing() {
        let run = run(true, &event()).await;

        assert_eq!(run.result.unwrap(), WithdrawEmailsOutcome::Duplicate);
        assert_eq!(run.log.calls(), ["begin", "claim_event", "commit"]);
    }
}
