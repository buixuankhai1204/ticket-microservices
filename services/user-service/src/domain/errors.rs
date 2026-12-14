use thiserror::Error;

#[derive(Debug, Error)]
pub enum UserError {
    #[error("user not found")]
    NotFound,
    #[error("email already registered")]
    EmailAlreadyExists,
    #[error("invalid email")]
    InvalidEmail,
    #[error("invalid email or password")]
    InvalidCredentials,
    #[error("password must be between 8 and 128 characters")]
    InvalidPassword,
    #[error("too many login attempts, try again later")]
    TooManyLoginAttempts,
    #[error("invalid pagination parameters")]
    InvalidPagination,
    #[error("invalid subscription: {0}")]
    InvalidSubscription(String),
    #[error("renewal cannot be retried: {0}")]
    RenewalNotRetryable(String),
    #[error("payment method cannot be used by this account")]
    PaymentMethodRejected,
    #[error("payment provider unavailable: {0}")]
    PaymentProviderUnavailable(String),
    #[error("booking is recorded for a different user or event")]
    BookingMismatch,
    #[error("invalid event notice: {0}")]
    InvalidEventNotice(String),
    #[error("repository error: {message}")]
    Repository {
        message: String,
        sqlstate: Option<String>,
    },
    #[error("password hashing error: {0}")]
    Hashing(String),
    #[error("token error: {0}")]
    Token(String),
}

impl UserError {
    pub fn repository(message: impl Into<String>) -> Self {
        UserError::Repository {
            message: message.into(),
            sqlstate: None,
        }
    }
}

/// Outcome of an outbound charge against the payment provider
/// (docs/sagas/renewal-subscriptions.md §5.1 / §5.2). `Declined` is a permanent
/// card problem → the dunning arm (3c); `Transient` is a provider blip →
/// backoff/give-up (3b). The renewal period is never advanced on either.
#[derive(Debug, Error)]
pub enum PaymentError {
    #[error("card declined: {code}")]
    Declined { code: String },
    #[error("payment provider transient failure: {0}")]
    Transient(String),
}

#[derive(Debug, Error)]
pub enum PaymentMethodError {
    #[error("payment method does not belong to the caller")]
    NotOwned,
    #[error("payment provider unavailable: {0}")]
    Unavailable(String),
}

impl From<PaymentMethodError> for UserError {
    fn from(error: PaymentMethodError) -> Self {
        match error {
            PaymentMethodError::NotOwned => UserError::PaymentMethodRejected,
            PaymentMethodError::Unavailable(message) => {
                UserError::PaymentProviderUnavailable(message)
            }
        }
    }
}

/// Failure of a best-effort dunning email send
/// (docs/sagas/renewal-subscriptions.md §5.9). Always logged and swallowed by
/// the caller — a lost dunning notice is re-sent by the next dunning pass.
#[derive(Debug, Error)]
#[error("email send failed: {0}")]
pub struct EmailError(pub String);
