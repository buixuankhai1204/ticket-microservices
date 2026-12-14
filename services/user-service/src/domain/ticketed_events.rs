use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::email_notification::{single_line, RescheduleNotice};
use super::errors::UserError;

const MAX_TEXT_CHARS: usize = 200;
const MAX_RAW_TEXT_BYTES: usize = 4096;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EventRescheduled {
    pub event_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub name: String,
    pub venue: String,
    pub old_starts_at: DateTime<Utc>,
    pub old_ends_at: DateTime<Utc>,
    pub new_starts_at: DateTime<Utc>,
    pub new_ends_at: DateTime<Utc>,
    pub rescheduled_at: DateTime<Utc>,
}

impl EventRescheduled {
    pub fn validate(&self, now: DateTime<Utc>) -> Result<(), UserError> {
        for (field, text) in [("name", &self.name), ("venue", &self.venue)] {
            if text.len() > MAX_RAW_TEXT_BYTES {
                return Err(UserError::InvalidEventNotice(format!(
                    "{field} is too long"
                )));
            }
            let shown = single_line(text);
            if !shown.chars().any(char::is_alphanumeric) {
                return Err(UserError::InvalidEventNotice(format!(
                    "{field} has no readable text"
                )));
            }
            if shown.chars().count() > MAX_TEXT_CHARS {
                return Err(UserError::InvalidEventNotice(format!(
                    "{field} is longer than {MAX_TEXT_CHARS} characters"
                )));
            }
        }
        if self.new_starts_at >= self.new_ends_at {
            return Err(UserError::InvalidEventNotice(
                "new dates end before they start".to_string(),
            ));
        }
        if self.new_starts_at <= now {
            return Err(UserError::InvalidEventNotice(
                "new dates are not in the future".to_string(),
            ));
        }
        Ok(())
    }

    pub fn notice(&self) -> RescheduleNotice {
        RescheduleNotice {
            name: single_line(&self.name),
            venue: single_line(&self.venue),
            old_starts_at: self.old_starts_at,
            old_ends_at: self.old_ends_at,
            new_starts_at: self.new_starts_at,
            new_ends_at: self.new_ends_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EventCancelled {
    pub event_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub reason: String,
    pub cancelled_at: DateTime<Utc>,
}
