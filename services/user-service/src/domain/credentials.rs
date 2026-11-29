use chrono::Duration;

use super::errors::UserError;

pub const MIN_PASSWORD_LENGTH: usize = 8;
pub const MAX_PASSWORD_LENGTH: usize = 128;
const MAX_EMAIL_LENGTH: usize = 254;
const MAX_LOCAL_PART_LENGTH: usize = 64;

pub fn normalize_email(raw: &str) -> String {
    raw.trim().to_lowercase()
}

pub fn validate_email(email: &str) -> Result<(), UserError> {
    let Some((local, domain)) = email.split_once('@') else {
        return Err(UserError::InvalidEmail);
    };
    let clean = |part: &str| {
        !part.is_empty()
            && !part.starts_with('.')
            && !part.ends_with('.')
            && !part.contains("..")
            && !part
                .chars()
                .any(|c| c == '@' || c.is_whitespace() || c.is_control())
    };
    if email.len() > MAX_EMAIL_LENGTH
        || local.len() > MAX_LOCAL_PART_LENGTH
        || !clean(local)
        || !clean(domain)
        || !domain.contains('.')
    {
        return Err(UserError::InvalidEmail);
    }
    Ok(())
}

pub fn validate_password(password: &str) -> Result<(), UserError> {
    if !(MIN_PASSWORD_LENGTH..=MAX_PASSWORD_LENGTH).contains(&password.chars().count()) {
        return Err(UserError::InvalidPassword);
    }
    Ok(())
}

#[derive(Debug, Clone, Copy)]
pub struct LoginThrottle {
    pub max_attempts: i32,
    pub window: Duration,
}

impl Default for LoginThrottle {
    fn default() -> Self {
        Self {
            max_attempts: 10,
            window: Duration::minutes(15),
        }
    }
}

impl LoginThrottle {
    pub fn allows(&self, attempts: i32) -> bool {
        attempts <= self.max_attempts
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_well_formed_addresses_are_accepted() {
        for email in ["ada@example.com", "ada.lovelace+tickets@mail.example.co.uk"] {
            assert!(validate_email(email).is_ok(), "{email}");
        }
        let long_local = format!("{}@example.com", "a".repeat(MAX_LOCAL_PART_LENGTH + 1));
        for email in [
            "",
            "ada",
            "@example.com",
            "ada@",
            "ada@localhost",
            "ada@@example.com",
            "ada @example.com",
            ".ada@example.com",
            "ada@example..com",
            "ada@example.com.",
            long_local.as_str(),
        ] {
            assert!(validate_email(email).is_err(), "{email:?}");
        }
        assert_eq!(normalize_email("  Ada@Example.COM "), "ada@example.com");
    }

    #[test]
    fn passwords_are_bounded_by_characters_not_bytes() {
        assert!(validate_password(&"é".repeat(MIN_PASSWORD_LENGTH)).is_ok());
        assert!(validate_password(&"a".repeat(MAX_PASSWORD_LENGTH)).is_ok());
        assert!(validate_password(&"é".repeat(MIN_PASSWORD_LENGTH - 1)).is_err());
        assert!(validate_password(&"a".repeat(MAX_PASSWORD_LENGTH + 1)).is_err());
    }
}
