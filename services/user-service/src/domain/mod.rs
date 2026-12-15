pub mod credentials;
pub mod email_notification;
pub mod entities;
pub mod errors;
pub mod events;
pub mod mailer;
pub mod membership;
pub mod membership_booking;
pub mod pagination;
pub mod ports;
pub mod renewal_attempt;
pub mod star_redemption;
pub mod star_transaction;
pub mod subscription;
pub mod ticketed_events;

pub use credentials::{normalize_email, validate_email, validate_password, LoginThrottle};
pub use email_notification::{
    ClaimedEmail, EmailKind, EmailNotification, EmailStatus, FailureOutcome, RescheduleNotice,
    MAX_EMAIL_ATTEMPTS,
};
pub use entities::User;
pub use errors::{EmailError, PaymentError, PaymentMethodError, UserError};
pub use events::{
    DomainEvent, StarRedemptionRejected, StarsRedeemed, SubscriptionCanceled,
    SubscriptionPaymentFailed, SubscriptionRenewed, UserCreated, UserLoggedIn,
};
pub use mailer::{Delivery, MailError, Mailer, OutgoingEmail};
pub use membership::{
    Membership, NextTier, RedemptionRejection, Tier, REDEEM_STEP_PERCENT, REDEEM_STEP_STARS,
    STARS_PER_EVENT,
};
pub use membership_booking::{MembershipBooking, MembershipBookingStatus};
pub use pagination::{Pagination, DEFAULT_LIMIT};
pub use ports::{
    ChargeOutcome, ChargeRequest, DunningEmail, EmailGateway, PasswordHasher, PaymentGateway,
    TokenIssuer,
};
pub use renewal_attempt::{
    DunningOutcome, RenewalAttempt, RenewalAttemptStatus, RenewalPolicy, TransientOutcome,
};
pub use star_redemption::{RejectionReason, StarRedemption, StarRedemptionStatus};
pub use star_transaction::{StarTransaction, StarTransactionKind};
pub use subscription::{BillingInterval, Plan, Subscription, SubscriptionStatus};
pub use ticketed_events::{EventCancelled, EventRescheduled};
