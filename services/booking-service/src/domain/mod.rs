pub mod discount;
pub mod entities;
pub mod errors;
pub mod events;
pub mod pagination;
pub mod seat_lock;

pub use discount::{Discount, DiscountStatus, MAX_DISCOUNT_STARS, MIN_DISCOUNT_STARS};
pub use entities::{Booking, BookingStatus};
pub use errors::BookingError;
pub use events::{
    BookingCancelled, BookingConfirmed, BookingHeld, BookingRequested, DomainEvent,
    SeatReservationFailed, SeatReserved, StarRedemptionRequested, StarRedemptionWithdrawn,
    REASON_HOLD_EXPIRED, REASON_RESERVATION_TIMEOUT, REASON_SEAT_UNAVAILABLE,
    REASON_USER_CANCELLED,
};
pub use pagination::{Pagination, DEFAULT_LIMIT};
pub use seat_lock::{SeatLock, SeatLockError, SeatLockOutcome};
