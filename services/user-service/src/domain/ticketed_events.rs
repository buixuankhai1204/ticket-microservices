use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::email_notification::RescheduleNotice;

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
    pub fn notice(&self) -> RescheduleNotice {
        RescheduleNotice {
            name: self.name.clone(),
            venue: self.venue.clone(),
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
