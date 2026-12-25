use chrono::{DateTime, Utc};
use uuid::Uuid;

use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum CheckInRefusal {
    #[error("booking is not confirmed")]
    NotConfirmed,
    #[error("booking is for another event")]
    WrongEvent,
    #[error("booking is already checked in")]
    AlreadyCheckedIn(DateTime<Utc>),
}

#[derive(Debug, Error)]
pub enum BookingError {
    #[error("booking not found")]
    NotFound,
    #[error("a booking must reference at least one seat")]
    NoSeats,
    #[error("the same seat appears more than once in the request")]
    DuplicateSeats,
    #[error("a booking may hold at most {0} seats")]
    TooManySeats(usize),
    #[error("seat limit reached: {held} of at most {limit} seats for this event are already held")]
    SeatLimitReached { limit: usize, held: i64 },
    #[error("booking is already in a terminal state")]
    AlreadyTerminal,
    #[error("the seats are not reserved yet")]
    NotAwaitingConfirmation,
    #[error("the seat hold has expired")]
    HoldExpired,
    #[error("event cancelled")]
    EventCancelled,
    #[error("the note must be 1 to 500 characters")]
    InvalidCancelNote,
    #[error(transparent)]
    CheckInRefused(#[from] CheckInRefusal),
    #[error("invalid stars")]
    InvalidStars,
    #[error("booking is not held")]
    NotHeld,
    #[error("booking has no price")]
    NoPrice,
    #[error("payment_required")]
    PaymentRequired,
    #[error("checkout already started")]
    CheckoutStarted,
    #[error("discount pending")]
    DiscountPending,
    #[error("discount already applied")]
    DiscountAlreadyApplied,
    #[error("discount percent {0} is outside 0 to 100")]
    InvalidDiscountPercent(i64),
    #[error("the answer names another user than the booking owner")]
    AnswerForAnotherUser,
    #[error("invalid pagination parameters")]
    InvalidPagination,
    #[error("unknown booking status {0:?}")]
    InvalidStatus(String),
    #[error("unknown booking status filter {0:?}")]
    InvalidStatusFilter(String),
    #[error("unknown discount status {0:?}")]
    InvalidDiscountStatus(String),
    #[error("a stored discount has no request id or stars")]
    IncompleteDiscount,
    #[error("booking {booking_id} cannot be read: {reason}")]
    UnreadableBooking { booking_id: Uuid, reason: String },
    #[error("booking {booking_id} could not be loaded: {message}")]
    ClaimedRowFailed {
        booking_id: Uuid,
        message: String,
        sqlstate: Option<String>,
    },
    /// `sqlstate` is the Postgres error code when the failure came from the
    /// database (`None` for a non-database repository failure, e.g. a
    /// pool-acquire timeout). Kept alongside the message so the Kafka consumer
    /// can classify retryable vs. permanent without re-parsing the message
    /// string — see `adapter/messaging/kafka/consumer.rs::is_retryable_sqlstate`.
    #[error("repository error: {message}")]
    Repository {
        message: String,
        sqlstate: Option<String>,
    },
}
