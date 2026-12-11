use std::fmt;

use async_trait::async_trait;
use thiserror::Error;
use uuid::Uuid;

use super::email_notification::EmailKind;

#[derive(Clone, PartialEq, Eq)]
pub struct OutgoingEmail {
    pub id: Uuid,
    pub kind: EmailKind,
    pub to: String,
    pub subject: String,
    pub body: String,
}

impl fmt::Debug for OutgoingEmail {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("OutgoingEmail")
            .field("id", &self.id)
            .field("kind", &self.kind)
            .finish_non_exhaustive()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Delivery {
    Sent,
    Skipped,
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum MailError {
    #[error("transient mail failure: {0}")]
    Transient(String),
    #[error("permanent mail failure: {0}")]
    Permanent(String),
}

const MAX_REASON_LEN: usize = 32;

impl MailError {
    pub fn is_transient(&self) -> bool {
        matches!(self, MailError::Transient(_))
    }

    pub fn reason(&self) -> &str {
        let (detail, fallback) = match self {
            MailError::Transient(detail) => (detail, "transient_failure"),
            MailError::Permanent(detail) => (detail, "permanent_failure"),
        };
        if is_reason_code(detail) {
            detail
        } else {
            fallback
        }
    }
}

fn is_reason_code(text: &str) -> bool {
    !text.is_empty()
        && text.len() <= MAX_REASON_LEN
        && text
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

#[cfg_attr(test, mockall::automock)]
#[async_trait]
pub trait Mailer: Send + Sync {
    async fn send(&self, email: &OutgoingEmail) -> Result<Delivery, MailError>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_short_code_is_kept_as_the_reason_and_server_text_falls_back_to_a_fixed_one() {
        let long_code = "a".repeat(MAX_REASON_LEN);
        let too_long = "a".repeat(MAX_REASON_LEN + 1);
        let cases = [
            (MailError::Transient("smtp_421".into()), "smtp_421"),
            (MailError::Permanent("smtp_550".into()), "smtp_550"),
            (MailError::Transient(long_code.clone()), long_code.as_str()),
            (MailError::Transient(too_long), "transient_failure"),
            (
                MailError::Permanent("550 5.1.1 <bob@example.com> unknown".into()),
                "permanent_failure",
            ),
            (MailError::Transient("Timeout".into()), "transient_failure"),
            (MailError::Transient(String::new()), "transient_failure"),
        ];
        for (error, expected) in cases {
            assert_eq!(error.reason(), expected, "{error:?}");
        }
    }

    #[test]
    fn debug_output_never_shows_the_address_or_the_body() {
        let email = OutgoingEmail {
            id: Uuid::nil(),
            kind: EmailKind::EventRescheduled,
            to: "bob@example.com".into(),
            subject: "New dates for Gala".into(),
            body: "secret body".into(),
        };
        let printed = format!("{email:?}");
        assert!(printed.contains("EventRescheduled"));
        assert!(!printed.contains("bob@example.com"));
        assert!(!printed.contains("secret body"));
    }
}
