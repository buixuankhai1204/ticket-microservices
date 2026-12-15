use std::time::Duration;

use async_trait::async_trait;
use lettre::message::header::ContentType;
use lettre::message::Mailbox;
use lettre::transport::smtp::authentication::Credentials;
use lettre::transport::smtp::Error as SmtpError;
use lettre::{AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor};

use crate::domain::{Delivery, MailError, Mailer, OutgoingEmail};

const DEFAULT_PORT: u16 = 587;
const DEFAULT_TIMEOUT_SECS: u64 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SmtpTls {
    StartTls,
    Tls,
    None,
}

impl SmtpTls {
    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "starttls" => Some(SmtpTls::StartTls),
            "tls" => Some(SmtpTls::Tls),
            "none" => Some(SmtpTls::None),
            _ => None,
        }
    }
}

#[derive(Clone)]
pub struct SmtpSettings {
    pub host: String,
    pub port: u16,
    pub tls: SmtpTls,
    pub credentials: Option<(String, String)>,
    pub from: String,
    pub timeout: Duration,
}

impl SmtpSettings {
    pub fn from_lookup(
        lookup: impl Fn(&str) -> Option<String>,
        read_secret: impl Fn(&str) -> Result<String, String>,
    ) -> Result<Option<Self>, String> {
        let set = |key: &str| lookup(key).filter(|value| !value.trim().is_empty());
        let Some(host) = set("SMTP_HOST") else {
            return Ok(None);
        };
        let from = set("SMTP_FROM").ok_or("SMTP_FROM must be set when SMTP_HOST is set")?;
        from.parse::<Mailbox>()
            .map_err(|_| "SMTP_FROM must be an email address")?;
        let tls = match set("SMTP_TLS") {
            None => SmtpTls::StartTls,
            Some(raw) => {
                SmtpTls::parse(raw.trim()).ok_or("SMTP_TLS must be starttls, tls or none")?
            }
        };
        let port = match set("SMTP_PORT") {
            None => DEFAULT_PORT,
            Some(raw) => raw
                .trim()
                .parse()
                .map_err(|_| "SMTP_PORT must be a port number")?,
        };
        let timeout_secs: u64 = match set("SMTP_TIMEOUT_SECS") {
            None => DEFAULT_TIMEOUT_SECS,
            Some(raw) => raw
                .trim()
                .parse()
                .ok()
                .filter(|secs| *secs > 0)
                .ok_or("SMTP_TIMEOUT_SECS must be a positive number of seconds")?,
        };
        let credentials = match (set("SMTP_USERNAME"), set("SMTP_PASSWORD_FILE")) {
            (None, None) => None,
            (Some(_), _) if tls == SmtpTls::None => {
                return Err(
                    "SMTP_TLS=none cannot be used with SMTP_USERNAME: the password would cross the network in clear text"
                        .to_string(),
                )
            }
            (Some(username), Some(path)) => {
                let password = read_secret(&path)?
                    .trim_end_matches(['\r', '\n'])
                    .to_string();
                if password.is_empty() {
                    return Err("SMTP_PASSWORD_FILE is empty".to_string());
                }
                Some((username, password))
            }
            _ => {
                return Err("SMTP_USERNAME and SMTP_PASSWORD_FILE must be set together".to_string())
            }
        };
        Ok(Some(Self {
            host: host.trim().to_string(),
            port,
            tls,
            credentials,
            from,
            timeout: Duration::from_secs(timeout_secs),
        }))
    }
}

pub struct SmtpMailer {
    transport: AsyncSmtpTransport<Tokio1Executor>,
    from: Mailbox,
    timeout: Duration,
}

impl SmtpMailer {
    pub fn new(settings: SmtpSettings) -> Result<Self, String> {
        let from: Mailbox = settings
            .from
            .parse()
            .map_err(|_| "SMTP_FROM must be an email address".to_string())?;
        let builder = match settings.tls {
            SmtpTls::StartTls => {
                AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&settings.host)
                    .map_err(|e| format!("SMTP_HOST cannot be used for STARTTLS: {e}"))?
            }
            SmtpTls::Tls => AsyncSmtpTransport::<Tokio1Executor>::relay(&settings.host)
                .map_err(|e| format!("SMTP_HOST cannot be used for TLS: {e}"))?,
            SmtpTls::None => {
                AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&settings.host)
            }
        };
        let mut builder = builder.port(settings.port).timeout(Some(settings.timeout));
        if let Some((username, password)) = settings.credentials {
            builder = builder.credentials(Credentials::new(username, password));
        }
        Ok(Self {
            transport: builder.build(),
            from,
            timeout: settings.timeout,
        })
    }
}

#[async_trait]
impl Mailer for SmtpMailer {
    async fn send(&self, email: &OutgoingEmail) -> Result<Delivery, MailError> {
        let to: Mailbox = email
            .to
            .parse()
            .map_err(|_| MailError::Permanent("recipient address is not valid".to_string()))?;
        let message = Message::builder()
            .from(self.from.clone())
            .to(to)
            .subject(email.subject.clone())
            .header(ContentType::TEXT_PLAIN)
            .body(email.body.clone())
            .map_err(|_| MailError::Permanent("message cannot be built".to_string()))?;

        match tokio::time::timeout(self.timeout, self.transport.send(message)).await {
            Err(_) => Err(MailError::Transient("smtp timed out".to_string())),
            Ok(Ok(_)) => Ok(Delivery::Sent),
            Ok(Err(error)) => Err(classify_error(&error)),
        }
    }
}

fn classify_error(error: &SmtpError) -> MailError {
    if let Some(code) = error.status() {
        return classify_reply(u16::from(code));
    }
    if error.is_timeout() {
        return MailError::Transient("smtp timed out".to_string());
    }
    if error.is_tls() {
        return MailError::Transient("smtp tls failed".to_string());
    }
    MailError::Transient("smtp connection failed".to_string())
}

fn classify_reply(code: u16) -> MailError {
    let reason = format!("smtp reply {code}");
    match code {
        530 | 534 | 535 => MailError::Transient(reason),
        500..=599 => MailError::Permanent(reason),
        _ => MailError::Transient(reason),
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    #[test]
    fn a_4xx_or_an_auth_reply_is_transient_and_any_other_5xx_is_permanent() {
        for code in [421, 450, 451, 452, 454, 530, 534, 535] {
            assert!(classify_reply(code).is_transient(), "{code}");
        }
        for code in [500, 501, 503, 521, 550, 551, 552, 553, 554, 556] {
            assert!(!classify_reply(code).is_transient(), "{code}");
        }
        assert_eq!(
            classify_reply(550),
            MailError::Permanent("smtp reply 550".to_string())
        );
    }

    fn settings(vars: &[(&str, &str)]) -> Result<Option<SmtpSettings>, String> {
        let vars: HashMap<String, String> = vars
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect();
        SmtpSettings::from_lookup(
            |key| vars.get(key).cloned(),
            |path| match path {
                "/run/secrets/smtp" => Ok("s3cret\n".to_string()),
                _ => Err(format!("cannot read {path}")),
            },
        )
    }

    #[test]
    fn startup_settings_fall_back_to_the_log_mailer_and_refuse_unsafe_or_incomplete_smtp() {
        assert!(settings(&[]).unwrap().is_none());
        assert!(settings(&[("SMTP_HOST", "  "), ("SMTP_TLS", "none")])
            .unwrap()
            .is_none());

        let chosen = settings(&[
            ("SMTP_HOST", "smtp.example.com"),
            ("SMTP_FROM", "tickets@example.com"),
            ("SMTP_USERNAME", "mailer"),
            ("SMTP_PASSWORD_FILE", "/run/secrets/smtp"),
        ])
        .unwrap()
        .unwrap();
        assert_eq!(chosen.port, 587);
        assert_eq!(chosen.tls, SmtpTls::StartTls);
        assert_eq!(chosen.timeout, Duration::from_secs(10));
        assert_eq!(
            chosen.credentials,
            Some(("mailer".to_string(), "s3cret".to_string()))
        );

        let refused = [
            vec![("SMTP_HOST", "smtp.example.com")],
            vec![
                ("SMTP_HOST", "smtp.example.com"),
                ("SMTP_FROM", "tickets@example.com"),
                ("SMTP_TLS", "none"),
                ("SMTP_USERNAME", "mailer"),
                ("SMTP_PASSWORD_FILE", "/run/secrets/smtp"),
            ],
            vec![
                ("SMTP_HOST", "smtp.example.com"),
                ("SMTP_FROM", "tickets@example.com"),
                ("SMTP_USERNAME", "mailer"),
            ],
            vec![
                ("SMTP_HOST", "smtp.example.com"),
                ("SMTP_FROM", "tickets@example.com"),
                ("SMTP_TLS", "ssl"),
            ],
        ];
        for vars in refused {
            assert!(settings(&vars).is_err(), "{vars:?}");
        }
    }
}
