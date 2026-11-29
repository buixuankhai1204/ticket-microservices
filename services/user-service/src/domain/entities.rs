use chrono::{DateTime, Utc};
use uuid::Uuid;

use super::credentials::{normalize_email, validate_email};
use super::errors::UserError;
use super::events::DomainEvent;

#[derive(Debug, Clone)]
pub struct User {
    pub id: Uuid,
    pub email: String,
    pub password_hash: String,
    pub created_at: DateTime<Utc>,
    pending_events: Vec<DomainEvent>,
}

impl User {
    pub fn new(email: String, password_hash: String) -> Result<Self, UserError> {
        let email = normalize_email(&email);
        validate_email(&email)?;

        Ok(Self {
            id: Uuid::new_v4(),
            email,
            password_hash,
            created_at: Utc::now(),
            pending_events: Vec::new(),
        })
    }

    pub fn from_persisted(
        id: Uuid,
        email: String,
        password_hash: String,
        created_at: DateTime<Utc>,
    ) -> Self {
        Self {
            id,
            email,
            password_hash,
            created_at,
            pending_events: Vec::new(),
        }
    }

    pub fn record_event(&mut self, event: DomainEvent) {
        self.pending_events.push(event);
    }

    pub fn pending_events(&self) -> &[DomainEvent] {
        &self.pending_events
    }
}
