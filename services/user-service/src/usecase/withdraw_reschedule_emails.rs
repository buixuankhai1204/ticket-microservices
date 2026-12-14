use std::sync::Arc;

use crate::domain::{EventCancelled, UserError};
use crate::platform::port::{EmailNotificationRepository, MembershipRepository, Transactor};
use crate::usecase::queue_reschedule_emails::RescheduleEmailOutcome;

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

    pub async fn execute(
        &self,
        event: EventCancelled,
    ) -> Result<RescheduleEmailOutcome, UserError> {
        let mut tx = self.db.begin().await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, event.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(RescheduleEmailOutcome::Duplicate);
        }

        let withdrawn = self
            .email_repository
            .withdraw_pending_for_event(&mut tx, event.ticketed_event_id)
            .await?;
        tx.commit().await?;
        Ok(RescheduleEmailOutcome::Applied {
            withdrawn,
            queued: 0,
        })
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
        result: Result<RescheduleEmailOutcome, UserError>,
        log: CallLog,
        withdrawn_for: Captured<Uuid>,
    }

    async fn run(duplicate: bool, event: &EventCancelled) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let withdrawn_for = Captured::default();

        let mut memberships = MockMembershipRepository::new();
        let l = log.clone();
        memberships.expect_claim_event().returning(move |_, _| {
            l.note("claim_event");
            Ok(!duplicate)
        });

        let mut emails = MockEmailNotificationRepository::new();
        let (l, captured) = (log.clone(), withdrawn_for.clone());
        emails
            .expect_withdraw_pending_for_event()
            .returning(move |_, ticketed_event_id| {
                l.note("withdraw_pending_for_event");
                captured.push(ticketed_event_id);
                Ok(4)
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
            withdrawn_for,
        }
    }

    #[tokio::test]
    async fn a_cancel_withdraws_the_events_pending_notices_once_and_a_redelivery_only_commits() {
        let event = EventCancelled {
            event_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            reason: "venue unavailable".to_string(),
            cancelled_at: Utc::now(),
        };

        let first = run(false, &event).await;
        let redelivered = run(true, &event).await;

        assert_eq!(
            first.result.unwrap(),
            RescheduleEmailOutcome::Applied {
                withdrawn: 4,
                queued: 0
            }
        );
        assert_eq!(
            first.log.calls(),
            [
                "begin",
                "claim_event",
                "withdraw_pending_for_event",
                "commit"
            ]
        );
        assert_eq!(first.withdrawn_for.only(), event.ticketed_event_id);

        assert_eq!(
            redelivered.result.unwrap(),
            RescheduleEmailOutcome::Duplicate
        );
        assert_eq!(redelivered.log.calls(), ["begin", "claim_event", "commit"]);
        assert!(redelivered.withdrawn_for.all().is_empty());
    }
}
