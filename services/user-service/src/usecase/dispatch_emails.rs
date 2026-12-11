use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};

use crate::domain::{
    ClaimedEmail, Delivery, FailureOutcome, Mailer, UserError, MAX_EMAIL_ATTEMPTS,
};
use crate::platform::port::{EmailNotificationRepository, Transactor};

const SEND_ALLOWANCE_SECS: i64 = 5;
const OVERDUE_AFTER_MINUTES: i64 = 15;
const INVALID_PAYLOAD: &str = "invalid_payload";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmailDispatchSettings {
    pub batch: i64,
    pub lease: Duration,
}

impl Default for EmailDispatchSettings {
    fn default() -> Self {
        Self {
            batch: 20,
            lease: Duration::seconds(600),
        }
    }
}

impl EmailDispatchSettings {
    pub fn lease_outlasts_batch(&self, send_timeout: Duration) -> bool {
        let per_email = send_timeout + Duration::seconds(SEND_ALLOWANCE_SECS);
        let worst_batch = per_email
            .num_milliseconds()
            .checked_mul(self.batch)
            .unwrap_or(i64::MAX);
        self.lease.num_milliseconds() > worst_batch
    }
}

enum Resolution {
    Sent,
    Skipped,
    Retry(DateTime<Utc>, String),
    Fail(String),
}

impl Resolution {
    fn outcome(&self) -> &'static str {
        match self {
            Resolution::Sent => "sent",
            Resolution::Skipped => "skipped",
            Resolution::Retry(..) => "retry_scheduled",
            Resolution::Fail(_) => "failed",
        }
    }

    fn reason(&self) -> Option<&str> {
        match self {
            Resolution::Retry(_, reason) | Resolution::Fail(reason) => Some(reason),
            Resolution::Sent | Resolution::Skipped => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EmailQueueHealth {
    pub overdue: i64,
    pub failed: i64,
}

pub struct DispatchEmailsUseCase {
    db: Arc<dyn Transactor>,
    repository: Arc<dyn EmailNotificationRepository>,
    mailer: Arc<dyn Mailer>,
    settings: EmailDispatchSettings,
}

impl DispatchEmailsUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        repository: Arc<dyn EmailNotificationRepository>,
        mailer: Arc<dyn Mailer>,
        settings: EmailDispatchSettings,
    ) -> Self {
        Self {
            db,
            repository,
            mailer,
            settings,
        }
    }

    pub fn batch_size(&self) -> usize {
        usize::try_from(self.settings.batch).unwrap_or(usize::MAX)
    }

    pub async fn claim(&self) -> Result<Vec<ClaimedEmail>, UserError> {
        let mut tx = self.db.begin().await?;
        let claimed = self
            .repository
            .claim_due(
                &mut tx,
                MAX_EMAIL_ATTEMPTS,
                self.settings.batch,
                self.settings.lease,
            )
            .await?;
        tx.commit().await?;
        Ok(claimed)
    }

    pub async fn deliver(&self, email: &ClaimedEmail) -> Result<(), UserError> {
        let resolution = match email.compose() {
            None => Resolution::Fail(INVALID_PAYLOAD.to_string()),
            Some(outgoing) => match self.mailer.send(&outgoing).await {
                Ok(Delivery::Sent) => Resolution::Sent,
                Ok(Delivery::Skipped) => Resolution::Skipped,
                Err(error) => {
                    let reason = error.reason().to_string();
                    match email.after_failure(error.is_transient(), Utc::now()) {
                        FailureOutcome::RetryAt(at) => Resolution::Retry(at, reason),
                        FailureOutcome::GiveUp => Resolution::Fail(reason),
                    }
                }
            },
        };

        let mut tx = self.db.begin().await?;
        let applied = match &resolution {
            Resolution::Sent => {
                self.repository
                    .mark_sent(&mut tx, email.id, email.attempts)
                    .await?
            }
            Resolution::Skipped => {
                self.repository
                    .mark_skipped(&mut tx, email.id, email.attempts)
                    .await?
            }
            Resolution::Retry(at, reason) => {
                self.repository
                    .reschedule(&mut tx, email.id, email.attempts, *at, reason)
                    .await?
            }
            Resolution::Fail(reason) => {
                self.repository
                    .mark_failed(&mut tx, email.id, email.attempts, reason)
                    .await?
            }
        };
        tx.commit().await?;

        tracing::info!(
            email_id = %email.id,
            kind = email.kind.as_str(),
            attempt = email.attempts,
            outcome = resolution.outcome(),
            reason = resolution.reason(),
            applied,
            "email dispatch result"
        );
        Ok(())
    }

    pub async fn health(&self) -> Result<EmailQueueHealth, UserError> {
        let mut tx = self.db.begin_read_only().await?;
        let overdue = self
            .repository
            .count_overdue(&mut tx, Duration::minutes(OVERDUE_AFTER_MINUTES))
            .await?;
        let failed = self.repository.count_failed(&mut tx).await?;
        tx.commit().await?;
        Ok(EmailQueueHealth { overdue, failed })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::mailer::MockMailer;
    use crate::domain::{EmailKind, MailError, RescheduleNotice};
    use crate::platform::port::testing::{CallLog, FakeDb};
    use crate::platform::port::MockEmailNotificationRepository;
    use chrono::TimeZone;
    use uuid::Uuid;

    fn claimed(attempts: i32, payload: serde_json::Value) -> ClaimedEmail {
        ClaimedEmail {
            id: Uuid::new_v4(),
            kind: EmailKind::EventRescheduled,
            attempts,
            to: "holder@example.com".to_string(),
            payload,
        }
    }

    fn notice() -> serde_json::Value {
        let at = |day| Utc.with_ymd_and_hms(2031, 5, day, 19, 0, 0).unwrap();
        serde_json::to_value(RescheduleNotice {
            name: "Gala".to_string(),
            venue: "Hall".to_string(),
            old_starts_at: at(1),
            old_ends_at: at(1),
            new_starts_at: at(2),
            new_ends_at: at(2),
        })
        .unwrap()
    }

    fn repository(log: &CallLog) -> MockEmailNotificationRepository {
        let mut repository = MockEmailNotificationRepository::new();
        let l = log.clone();
        repository
            .expect_claim_due()
            .returning(move |_, max_attempts, batch, lease| {
                l.note(&format!(
                    "claim_due {max_attempts} {batch} {}",
                    lease.num_seconds()
                ));
                Ok(vec![])
            });
        let l = log.clone();
        repository
            .expect_mark_sent()
            .returning(move |_, _, attempts| {
                l.note(&format!("mark_sent {attempts}"));
                Ok(true)
            });
        let l = log.clone();
        repository
            .expect_mark_skipped()
            .returning(move |_, _, attempts| {
                l.note(&format!("mark_skipped {attempts}"));
                Ok(true)
            });
        let l = log.clone();
        repository
            .expect_reschedule()
            .returning(move |_, _, attempts, at, reason| {
                let minutes = (at - Utc::now()).num_seconds() as f64 / 60.0;
                l.note(&format!(
                    "reschedule {attempts} {} {reason}",
                    minutes.round()
                ));
                Ok(true)
            });
        let l = log.clone();
        repository
            .expect_mark_failed()
            .returning(move |_, _, attempts, reason| {
                l.note(&format!("mark_failed {attempts} {reason}"));
                Ok(true)
            });
        repository
    }

    fn mailer(log: &CallLog, result: Result<Delivery, MailError>) -> MockMailer {
        let mut mailer = MockMailer::new();
        let l = log.clone();
        mailer.expect_send().returning(move |email| {
            assert_eq!(email.to, "holder@example.com");
            assert_eq!(email.subject, "New dates for Gala");
            l.note("send");
            result.clone()
        });
        mailer
    }

    #[test]
    fn the_lease_must_be_strictly_above_the_batch_times_the_send_timeout_plus_five_seconds() {
        let ten_secs = Duration::seconds(10);
        assert!(EmailDispatchSettings::default().lease_outlasts_batch(ten_secs));
        let with_lease = |secs| EmailDispatchSettings {
            batch: 20,
            lease: Duration::seconds(secs),
        };
        assert!(!with_lease(300).lease_outlasts_batch(ten_secs));
        assert!(with_lease(301).lease_outlasts_batch(ten_secs));
        let huge_batch = EmailDispatchSettings {
            batch: i64::MAX,
            lease: Duration::seconds(600),
        };
        assert!(!huge_batch.lease_outlasts_batch(ten_secs));
    }

    #[tokio::test]
    async fn the_claim_commits_before_any_send_with_the_attempt_cap_batch_and_lease() {
        let db = FakeDb::new();
        let log = db.log();
        let use_case = DispatchEmailsUseCase::new(
            db.transactor(),
            Arc::new(repository(&log)),
            Arc::new(MockMailer::new()),
            EmailDispatchSettings::default(),
        );

        use_case.claim().await.unwrap();

        assert_eq!(log.calls(), ["begin", "claim_due 10 20 600", "commit"]);
    }

    #[tokio::test]
    async fn each_result_is_stored_in_its_own_transaction_after_the_send() {
        let cases = [
            (1, notice(), Ok(Delivery::Sent), Some("mark_sent 1")),
            (1, notice(), Ok(Delivery::Skipped), Some("mark_skipped 1")),
            (
                3,
                notice(),
                Err(MailError::Transient("smtp_421".into())),
                Some("reschedule 3 4 smtp_421"),
            ),
            (
                9,
                notice(),
                Err(MailError::Transient("timeout".into())),
                Some("reschedule 9 60 timeout"),
            ),
            (
                10,
                notice(),
                Err(MailError::Transient("smtp_421".into())),
                Some("mark_failed 10 smtp_421"),
            ),
            (
                1,
                notice(),
                Err(MailError::Permanent(
                    "550 <holder@example.com> unknown".into(),
                )),
                Some("mark_failed 1 permanent_failure"),
            ),
            (
                1,
                serde_json::json!({"name": "Gala"}),
                Ok(Delivery::Sent),
                None,
            ),
        ];
        for (attempts, payload, result, write) in cases {
            let db = FakeDb::new();
            let log = db.log();
            let use_case = DispatchEmailsUseCase::new(
                db.transactor(),
                Arc::new(repository(&log)),
                Arc::new(mailer(&log, result.clone())),
                EmailDispatchSettings::default(),
            );

            use_case.deliver(&claimed(attempts, payload)).await.unwrap();

            let expected = match write {
                Some(write) => vec!["send", "begin", write, "commit"],
                None => vec!["begin", "mark_failed 1 invalid_payload", "commit"],
            };
            assert_eq!(log.calls(), expected, "{attempts} {result:?}");
        }
    }
}
