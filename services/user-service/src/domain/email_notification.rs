use std::fmt;

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::mailer::OutgoingEmail;

pub const MAX_EMAIL_ATTEMPTS: i32 = 10;

const FIRST_RETRY_DELAY_SECS: i64 = 60;
const MAX_RETRY_DELAY_SECS: i64 = 3600;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmailKind {
    EventRescheduled,
}

impl EmailKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            EmailKind::EventRescheduled => "event_rescheduled",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "event_rescheduled" => Some(EmailKind::EventRescheduled),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmailStatus {
    Pending,
    Sent,
    Skipped,
    Withdrawn,
    Failed,
}

impl EmailStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            EmailStatus::Pending => "pending",
            EmailStatus::Sent => "sent",
            EmailStatus::Skipped => "skipped",
            EmailStatus::Withdrawn => "withdrawn",
            EmailStatus::Failed => "failed",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        match raw {
            "pending" => Some(EmailStatus::Pending),
            "sent" => Some(EmailStatus::Sent),
            "skipped" => Some(EmailStatus::Skipped),
            "withdrawn" => Some(EmailStatus::Withdrawn),
            "failed" => Some(EmailStatus::Failed),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FailureOutcome {
    RetryAt(DateTime<Utc>),
    GiveUp,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RescheduleNotice {
    pub name: String,
    pub venue: String,
    pub old_starts_at: DateTime<Utc>,
    pub old_ends_at: DateTime<Utc>,
    pub new_starts_at: DateTime<Utc>,
    pub new_ends_at: DateTime<Utc>,
}

impl RescheduleNotice {
    pub fn render(&self) -> (String, String) {
        let name = single_line(&self.name);
        let venue = single_line(&self.venue);
        let subject = format!("New dates for {name}");
        let body = format!(
            "The dates of {name} at {venue} have changed.\n\
             \n\
             Previous dates: {} to {}\n\
             New dates: {} to {}\n\
             \n\
             Your confirmed booking is for this event. You can see it in your account.\n",
            utc(self.old_starts_at),
            utc(self.old_ends_at),
            utc(self.new_starts_at),
            utc(self.new_ends_at),
        );
        (subject, body)
    }
}

pub(super) fn single_line(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control() && !is_format_or_separator(*c))
        .collect::<String>()
        .trim()
        .to_string()
}

fn is_format_or_separator(c: char) -> bool {
    matches!(
        c,
        '\u{00AD}'
            | '\u{034F}'
            | '\u{0600}'..='\u{0605}'
            | '\u{115F}'..='\u{1160}'
            | '\u{17B4}'..='\u{17B5}'
            | '\u{3164}'
            | '\u{FFA0}'
            | '\u{061C}'
            | '\u{06DD}'
            | '\u{070F}'
            | '\u{0890}'..='\u{0891}'
            | '\u{08E2}'
            | '\u{180E}'
            | '\u{200B}'..='\u{200F}'
            | '\u{2028}'..='\u{202E}'
            | '\u{2060}'..='\u{2064}'
            | '\u{2066}'..='\u{206F}'
            | '\u{FEFF}'
            | '\u{FFF9}'..='\u{FFFB}'
            | '\u{110BD}'
            | '\u{110CD}'
            | '\u{13430}'..='\u{1343F}'
            | '\u{1BCA0}'..='\u{1BCA3}'
            | '\u{1D173}'..='\u{1D17A}'
            | '\u{E0001}'
            | '\u{E0020}'..='\u{E007F}'
    )
}

fn utc(at: DateTime<Utc>) -> String {
    at.format("%Y-%m-%d %H:%M UTC").to_string()
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmailNotification {
    pub id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub kind: EmailKind,
    pub source_event_id: Uuid,
    pub payload: RescheduleNotice,
    pub status: EmailStatus,
    pub attempts: i32,
    pub next_attempt_at: DateTime<Utc>,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub sent_at: Option<DateTime<Utc>>,
}

impl EmailNotification {
    pub fn queued_reschedule(
        user_id: Uuid,
        ticketed_event_id: Uuid,
        source_event_id: Uuid,
        notice: RescheduleNotice,
        now: DateTime<Utc>,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            user_id,
            ticketed_event_id,
            kind: EmailKind::EventRescheduled,
            source_event_id,
            payload: notice,
            status: EmailStatus::Pending,
            attempts: 0,
            next_attempt_at: now,
            last_error: None,
            created_at: now,
            sent_at: None,
        }
    }

    pub fn queued_for_late_holder(
        user_id: Uuid,
        ticketed_event_id: Uuid,
        source_event_id: Uuid,
        notice: RescheduleNotice,
        now: DateTime<Utc>,
    ) -> Option<Self> {
        if notice.new_ends_at <= now {
            return None;
        }
        Some(Self::queued_reschedule(
            user_id,
            ticketed_event_id,
            source_event_id,
            notice,
            now,
        ))
    }

    pub fn after_failure(&self, transient: bool, now: DateTime<Utc>) -> FailureOutcome {
        failure_outcome(self.attempts, transient, now)
    }
}

fn failure_outcome(attempts: i32, transient: bool, now: DateTime<Utc>) -> FailureOutcome {
    if !transient || attempts >= MAX_EMAIL_ATTEMPTS {
        return FailureOutcome::GiveUp;
    }
    let doublings = (attempts.max(1) - 1).min(16) as u32;
    let delay = (FIRST_RETRY_DELAY_SECS << doublings).min(MAX_RETRY_DELAY_SECS);
    FailureOutcome::RetryAt(now + Duration::seconds(delay))
}

#[derive(Clone, PartialEq)]
pub struct ClaimedEmail {
    pub id: Uuid,
    pub kind: EmailKind,
    pub attempts: i32,
    pub to: String,
    pub payload: serde_json::Value,
}

impl ClaimedEmail {
    pub fn compose(&self) -> Option<OutgoingEmail> {
        let (subject, body) = match self.kind {
            EmailKind::EventRescheduled => {
                serde_json::from_value::<RescheduleNotice>(self.payload.clone())
                    .ok()?
                    .render()
            }
        };
        Some(OutgoingEmail {
            id: self.id,
            kind: self.kind,
            to: self.to.clone(),
            subject,
            body,
        })
    }

    pub fn after_failure(&self, transient: bool, now: DateTime<Utc>) -> FailureOutcome {
        failure_outcome(self.attempts, transient, now)
    }
}

impl fmt::Debug for ClaimedEmail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ClaimedEmail")
            .field("id", &self.id)
            .field("kind", &self.kind)
            .field("attempts", &self.attempts)
            .finish_non_exhaustive()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(hour: u32, minute: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2031, 5, 1, hour, minute, 0).unwrap()
    }

    fn notice(name: &str, venue: &str) -> RescheduleNotice {
        RescheduleNotice {
            name: name.to_string(),
            venue: venue.to_string(),
            old_starts_at: at(19, 0),
            old_ends_at: at(22, 30),
            new_starts_at: Utc.with_ymd_and_hms(2031, 6, 2, 20, 15, 0).unwrap(),
            new_ends_at: Utc.with_ymd_and_hms(2031, 6, 2, 23, 0, 0).unwrap(),
        }
    }

    fn email_at_attempt(attempts: i32) -> EmailNotification {
        EmailNotification {
            id: Uuid::new_v4(),
            user_id: Uuid::new_v4(),
            ticketed_event_id: Uuid::new_v4(),
            kind: EmailKind::EventRescheduled,
            source_event_id: Uuid::new_v4(),
            payload: notice("Show", "Hall"),
            status: EmailStatus::Pending,
            attempts,
            next_attempt_at: at(0, 0),
            last_error: None,
            created_at: at(0, 0),
            sent_at: None,
        }
    }

    #[test]
    fn a_transient_failure_backs_off_from_one_minute_doubling_to_an_hour_and_gives_up_at_ten() {
        let now = at(12, 0);
        let expected_delays_mins = [1, 2, 4, 8, 16, 32, 60, 60, 60];
        for (index, minutes) in expected_delays_mins.iter().enumerate() {
            let attempts = index as i32 + 1;
            assert_eq!(
                email_at_attempt(attempts).after_failure(true, now),
                FailureOutcome::RetryAt(now + Duration::minutes(*minutes)),
                "attempt {attempts}"
            );
        }
        assert_eq!(
            email_at_attempt(10).after_failure(true, now),
            FailureOutcome::GiveUp
        );
        assert_eq!(
            email_at_attempt(11).after_failure(true, now),
            FailureOutcome::GiveUp
        );
        assert_eq!(
            email_at_attempt(1).after_failure(false, now),
            FailureOutcome::GiveUp
        );
    }

    #[test]
    fn render_keeps_admin_text_on_one_line_and_shows_both_date_ranges_in_utc() {
        let (subject, body) = notice(
            "Gala\r\nBcc: victim@example.com\u{2028}Night\t",
            "Main\nHall\u{0}\u{1b}[31m",
        )
        .render();

        assert_eq!(subject, "New dates for GalaBcc: victim@example.comNight");
        assert!(!subject.chars().any(|c| c.is_control()));
        assert!(body.starts_with(
            "The dates of GalaBcc: victim@example.comNight at MainHall[31m have changed.\n"
        ));
        assert!(body.contains("Previous dates: 2031-05-01 19:00 UTC to 2031-05-01 22:30 UTC\n"));
        assert!(body.contains("New dates: 2031-06-02 20:15 UTC to 2031-06-02 23:00 UTC\n"));
        assert_eq!(body.lines().filter(|l| l.contains("Bcc:")).count(), 1);
    }

    #[test]
    fn a_late_holder_is_queued_the_notice_only_while_the_new_end_is_still_ahead() {
        let notice = notice("Show", "Hall");
        let queue_at = |now| {
            EmailNotification::queued_for_late_holder(
                Uuid::new_v4(),
                Uuid::new_v4(),
                Uuid::new_v4(),
                notice.clone(),
                now,
            )
        };

        let in_progress = queue_at(notice.new_starts_at + Duration::hours(1));
        let just_before_end = queue_at(notice.new_ends_at - Duration::seconds(1));
        let at_end = queue_at(notice.new_ends_at);

        assert_eq!(in_progress.unwrap().status, EmailStatus::Pending);
        assert_eq!(just_before_end.unwrap().status, EmailStatus::Pending);
        assert!(at_end.is_none());
    }
}
