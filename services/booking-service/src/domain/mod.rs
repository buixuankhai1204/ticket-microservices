pub mod discount;
pub mod entities;
pub mod errors;
pub mod events;
pub mod filter;
pub mod pagination;
pub mod seat_lock;
pub mod summary;

pub use discount::{
    check_percent, Discount, DiscountStatus, RejectionReason, MAX_DISCOUNT_STARS,
    MIN_DISCOUNT_STARS,
};
pub use entities::{AdminRecord, Booking, BookingStatus};
pub use errors::BookingError;
pub use events::{
    BookingCancelled, BookingConfirmed, BookingHeld, BookingRequested, DomainEvent, EventCancelled,
    SeatReservationFailed, SeatReserved, StarRedemptionRejected, StarRedemptionRequested,
    StarRedemptionWithdrawn, StarsRedeemed, REASON_BOOKING_QUARANTINED, REASON_EVENT_CANCELLED,
    REASON_HOLD_EXPIRED, REASON_RESERVATION_TIMEOUT, REASON_SEAT_UNAVAILABLE,
    REASON_USER_CANCELLED,
};
pub use filter::BookingFilter;
pub use pagination::{Pagination, DEFAULT_LIMIT};
pub use seat_lock::{SeatLock, SeatLockError, SeatLockOutcome};
pub use summary::{BookingSummary, BookingTally, StatusCounts};
