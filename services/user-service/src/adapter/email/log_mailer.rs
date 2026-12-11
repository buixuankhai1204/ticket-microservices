use async_trait::async_trait;

use crate::domain::{Delivery, MailError, Mailer, OutgoingEmail};

pub struct LogMailer;

#[async_trait]
impl Mailer for LogMailer {
    async fn send(&self, email: &OutgoingEmail) -> Result<Delivery, MailError> {
        tracing::info!(
            email_id = %email.id,
            kind = email.kind.as_str(),
            "SMTP is not configured, email skipped"
        );
        Ok(Delivery::Skipped)
    }
}
