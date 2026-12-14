use std::sync::Arc;

use chrono::Utc;

use crate::domain::{EventRescheduled, UserError};
use crate::platform::port::{EmailNotificationRepository, MembershipRepository, Transactor};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RescheduleEmailOutcome {
    Applied { withdrawn: u64, queued: u64 },
    Duplicate,
}

pub struct QueueRescheduleEmailsUseCase {
    db: Arc<dyn Transactor>,
    membership_repository: Arc<dyn MembershipRepository>,
    email_repository: Arc<dyn EmailNotificationRepository>,
}

impl QueueRescheduleEmailsUseCase {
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
        event: EventRescheduled,
    ) -> Result<RescheduleEmailOutcome, UserError> {
        let now = Utc::now();
        event.validate()?;
        let notice = event.notice();
        let mut tx = self.db.begin().await?;

        if !self
            .membership_repository
            .claim_event(&mut tx, event.event_id)
            .await?
        {
            tx.commit().await?;
            return Ok(RescheduleEmailOutcome::Duplicate);
        }

        self.email_repository
            .lock_event(&mut tx, event.ticketed_event_id)
            .await?;
        let withdrawn = self
            .email_repository
            .withdraw_pending_for_event(&mut tx, event.ticketed_event_id)
            .await?;
        self.email_repository
            .record_reschedule(&mut tx, event.ticketed_event_id, event.event_id, &notice)
            .await?;
        let queued = self
            .email_repository
            .queue_for_confirmed_holders(
                &mut tx,
                event.ticketed_event_id,
                event.event_id,
                &notice,
                now,
            )
            .await?;
        tx.commit().await?;
        Ok(RescheduleEmailOutcome::Applied { withdrawn, queued })
    }
}

#[cfg(test)]
mod tests {
    use chrono::{TimeZone, Utc};
    use uuid::Uuid;

    use super::*;
    use crate::domain::RescheduleNotice;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::{MockEmailNotificationRepository, MockMembershipRepository};

    struct Run {
        result: Result<RescheduleEmailOutcome, UserError>,
        log: CallLog,
        locked: Captured<Uuid>,
        recorded: Captured<(Uuid, Uuid, RescheduleNotice)>,
        queued: Captured<(Uuid, Uuid, RescheduleNotice)>,
    }

    fn written_for(event: &EventRescheduled) -> (Uuid, Uuid, RescheduleNotice) {
        (event.ticketed_event_id, event.event_id, event.notice())
    }

    fn event() -> EventRescheduled {
        EventRescheduled {
            event_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            name: "Gala".to_string(),
            venue: "Hall".to_string(),
            old_starts_at: Utc.with_ymd_and_hms(2031, 5, 1, 19, 0, 0).unwrap(),
            old_ends_at: Utc.with_ymd_and_hms(2031, 5, 1, 22, 0, 0).unwrap(),
            new_starts_at: Utc.with_ymd_and_hms(2031, 6, 2, 20, 0, 0).unwrap(),
            new_ends_at: Utc.with_ymd_and_hms(2031, 6, 2, 23, 0, 0).unwrap(),
            rescheduled_at: Utc.with_ymd_and_hms(2031, 4, 1, 9, 0, 0).unwrap(),
        }
    }

    async fn run(duplicate: bool, queue_fails: bool, event: &EventRescheduled) -> Run {
        let db = FakeDb::new();
        let log = db.log();
        let locked = Captured::default();
        let recorded = Captured::default();
        let queued = Captured::default();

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
        let l = log.clone();
        emails
            .expect_withdraw_pending_for_event()
            .returning(move |_, _| {
                l.note("withdraw_pending_for_event");
                Ok(3)
            });
        let (l, captured) = (log.clone(), recorded.clone());
        emails.expect_record_reschedule().returning(
            move |_, ticketed_event_id, source_event_id, notice| {
                l.note("record_reschedule");
                captured.push((ticketed_event_id, source_event_id, notice.clone()));
                Ok(())
            },
        );
        let (l, captured) = (log.clone(), queued.clone());
        emails.expect_queue_for_confirmed_holders().returning(
            move |_, ticketed_event_id, source_event_id, notice, _| {
                l.note("queue_for_confirmed_holders");
                captured.push((ticketed_event_id, source_event_id, notice.clone()));
                if queue_fails {
                    return Err(UserError::Repository {
                        message: "deadlock detected".to_string(),
                        sqlstate: Some("40P01".to_string()),
                    });
                }
                Ok(2)
            },
        );

        let result = QueueRescheduleEmailsUseCase::new(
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
            recorded,
            queued,
        }
    }

    #[tokio::test]
    async fn a_reschedule_claims_the_event_then_locks_the_ticketed_event_before_any_email_write() {
        let event = event();

        let run = run(false, false, &event).await;

        assert_eq!(
            run.result.unwrap(),
            RescheduleEmailOutcome::Applied {
                withdrawn: 3,
                queued: 2
            }
        );
        assert_eq!(
            run.log.calls(),
            [
                "begin",
                "claim_event",
                "lock_event",
                "withdraw_pending_for_event",
                "record_reschedule",
                "queue_for_confirmed_holders",
                "commit"
            ]
        );
        assert_eq!(run.locked.only(), event.ticketed_event_id);
        assert_eq!(run.recorded.only(), written_for(&event));
        assert_eq!(run.queued.only(), written_for(&event));
    }

    #[tokio::test]
    async fn extending_an_event_already_in_progress_records_and_queues_the_notice() {
        let mut in_progress = event();
        in_progress.new_starts_at = Utc.with_ymd_and_hms(2020, 1, 1, 19, 0, 0).unwrap();

        let run = run(false, false, &in_progress).await;

        assert_eq!(
            run.result.unwrap(),
            RescheduleEmailOutcome::Applied {
                withdrawn: 3,
                queued: 2
            }
        );
        assert_eq!(run.recorded.only(), written_for(&in_progress));
        assert_eq!(run.queued.only(), written_for(&in_progress));
    }

    #[tokio::test]
    async fn an_unusable_notice_is_refused_before_any_transaction_is_opened() {
        let valid = event();
        let mut oversize_name = valid.clone();
        oversize_name.name = "x".repeat(201);
        let mut invisible_name = valid.clone();
        invisible_name.name = "\u{3164}\u{FFA0}\u{2800}\u{034F}\u{115F}".to_string();
        let mut blank_venue = valid.clone();
        blank_venue.venue = " \r\n \u{200B}\u{202E} ".to_string();
        let mut ends_before_it_starts = valid.clone();
        ends_before_it_starts.new_ends_at = valid.new_starts_at;

        for refused in [
            oversize_name,
            invisible_name,
            blank_venue,
            ends_before_it_starts,
        ] {
            let run = run(false, false, &refused).await;

            assert!(matches!(run.result, Err(UserError::InvalidEventNotice(_))));
            assert!(run.log.calls().is_empty());
        }
    }

    #[tokio::test]
    async fn the_stored_notice_is_the_sanitised_text_and_a_huge_raw_field_is_refused() {
        let noise = "\u{0}\u{202E}\u{200B} \t\r\n".repeat(100);
        let mut padded = event();
        padded.name = format!("{noise}Gala{noise}");
        padded.venue = format!("{noise}Hall");
        let mut huge = event();
        huge.name = format!("{noise}Gala{}", noise.repeat(1000));

        let accepted = run(false, false, &padded).await;
        let refused = run(false, false, &huge).await;

        assert!(accepted.result.is_ok());
        let notice = padded.notice();
        assert_eq!(
            (notice.name.as_str(), notice.venue.as_str()),
            ("Gala", "Hall")
        );
        assert!(huge.name.len() > 1_000_000);
        assert!(matches!(
            refused.result,
            Err(UserError::InvalidEventNotice(_))
        ));
        assert!(refused.log.calls().is_empty());
    }

    #[tokio::test]
    async fn a_redelivered_reschedule_commits_without_locking_or_touching_any_email() {
        let run = run(true, false, &event()).await;

        assert_eq!(run.result.unwrap(), RescheduleEmailOutcome::Duplicate);
        assert_eq!(run.log.calls(), ["begin", "claim_event", "commit"]);
    }

    #[tokio::test]
    async fn a_failed_queue_commits_nothing_and_keeps_its_sqlstate() {
        let run = run(false, true, &event()).await;

        assert!(matches!(
            run.result,
            Err(UserError::Repository { sqlstate: Some(ref code), .. }) if code == "40P01"
        ));
        assert!(!run.log.committed());
    }
}
