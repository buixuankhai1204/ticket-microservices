use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::entities::{Booking, BookingStatus};
use super::errors::BookingError;

pub const MIN_DISCOUNT_STARS: i64 = 1;
pub const MAX_DISCOUNT_STARS: i64 = 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiscountStatus {
    Pending,
    Applied,
    Rejected,
}

impl DiscountStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            DiscountStatus::Pending => "pending",
            DiscountStatus::Applied => "applied",
            DiscountStatus::Rejected => "rejected",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, BookingError> {
        match raw {
            "pending" => Ok(DiscountStatus::Pending),
            "applied" => Ok(DiscountStatus::Applied),
            "rejected" => Ok(DiscountStatus::Rejected),
            other => Err(BookingError::InvalidDiscountStatus(other.to_string())),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RejectionReason {
    InvalidAmount,
    TierLimit,
    InsufficientStars,
    BookingClosed,
    AlreadyRedeemed,
}

impl RejectionReason {
    pub fn as_str(&self) -> &'static str {
        match self {
            RejectionReason::InvalidAmount => "invalid_amount",
            RejectionReason::TierLimit => "tier_limit",
            RejectionReason::InsufficientStars => "insufficient_stars",
            RejectionReason::BookingClosed => "booking_closed",
            RejectionReason::AlreadyRedeemed => "already_redeemed",
        }
    }
}

pub fn check_percent(percent: i64) -> Result<i32, BookingError> {
    match i32::try_from(percent) {
        Ok(bounded) if (0..=100).contains(&bounded) => Ok(bounded),
        _ => Err(BookingError::InvalidDiscountPercent(percent)),
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Discount {
    pub request_id: Uuid,
    pub status: DiscountStatus,
    pub stars: i64,
    pub percent: Option<i32>,
    pub discount_minor: Option<i64>,
    pub reason: Option<String>,
}

impl Discount {
    pub fn request(stars: i64) -> Result<Self, BookingError> {
        if !(MIN_DISCOUNT_STARS..=MAX_DISCOUNT_STARS).contains(&stars) {
            return Err(BookingError::InvalidStars);
        }
        Ok(Self {
            request_id: Uuid::new_v4(),
            status: DiscountStatus::Pending,
            stars,
            percent: None,
            discount_minor: None,
            reason: None,
        })
    }
}

impl Booking {
    pub fn request_discount(
        &mut self,
        discount: Discount,
        now: DateTime<Utc>,
    ) -> Result<(), BookingError> {
        if self.status != BookingStatus::Held {
            return Err(BookingError::NotHeld);
        }
        if self.payment_requested_at.is_some() {
            return Err(BookingError::CheckoutStarted);
        }
        if self.hold_expired(now) {
            return Err(BookingError::HoldExpired);
        }
        if self.subtotal_minor.is_none_or(|subtotal| subtotal <= 0) {
            return Err(BookingError::NoPrice);
        }
        match self.discount.as_ref().map(|current| current.status) {
            Some(DiscountStatus::Pending) => Err(BookingError::DiscountPending),
            Some(DiscountStatus::Applied) => Err(BookingError::DiscountAlreadyApplied),
            Some(DiscountStatus::Rejected) | None => {
                self.discount = Some(discount);
                Ok(())
            }
        }
    }

    pub fn apply_discount(&mut self, request_id: Uuid, percent: i32) -> Result<bool, BookingError> {
        check_percent(i64::from(percent))?;
        let Some(subtotal) = self.subtotal_minor else {
            return Ok(false);
        };
        let Some(discount) = self.awaiting_answer(request_id) else {
            return Ok(false);
        };
        discount.status = DiscountStatus::Applied;
        discount.percent = Some(percent);
        discount.discount_minor = Some(percent_of(subtotal, percent));
        Ok(true)
    }

    pub fn reject_discount(&mut self, request_id: Uuid, reason: impl Into<String>) -> bool {
        let Some(discount) = self.awaiting_answer(request_id) else {
            return false;
        };
        discount.status = DiscountStatus::Rejected;
        discount.reason = Some(reason.into());
        true
    }

    pub fn withdraw_discount(&mut self) -> Result<Option<Uuid>, BookingError> {
        if self.status != BookingStatus::Held {
            return Err(BookingError::NotHeld);
        }
        let removes_one = self
            .discount
            .as_ref()
            .is_some_and(|discount| discount.status != DiscountStatus::Rejected);
        if self.payment_requested_at.is_some() && removes_one {
            return Err(BookingError::CheckoutStarted);
        }
        Ok(self
            .discount
            .take()
            .filter(|discount| discount.status != DiscountStatus::Rejected)
            .map(|discount| discount.request_id))
    }

    pub fn visible_discount(&self) -> Option<&Discount> {
        self.discount
            .as_ref()
            .filter(|_| self.status != BookingStatus::Cancelled)
    }

    pub fn total_minor(&self) -> Option<i64> {
        let off = self
            .visible_discount()
            .filter(|discount| discount.status == DiscountStatus::Applied)
            .and_then(|discount| discount.discount_minor)
            .unwrap_or(0);
        self.subtotal_minor.map(|subtotal| subtotal - off)
    }

    fn awaiting_answer(&mut self, request_id: Uuid) -> Option<&mut Discount> {
        if self.status != BookingStatus::Held {
            return None;
        }
        self.discount.as_mut().filter(|discount| {
            discount.status == DiscountStatus::Pending && discount.request_id == request_id
        })
    }
}

fn percent_of(amount: i64, percent: i32) -> i64 {
    (i128::from(amount) * i128::from(percent) / 100) as i64
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;

    use super::*;

    fn pending_booking() -> Booking {
        Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap()
    }

    fn held(subtotal: Option<i64>, now: DateTime<Utc>) -> Booking {
        let mut booking = pending_booking();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.subtotal_minor = subtotal;
        booking
    }

    fn awaiting(subtotal: i64, now: DateTime<Utc>) -> (Booking, Uuid) {
        let mut booking = held(Some(subtotal), now);
        let discount = Discount::request(20).unwrap();
        let request_id = discount.request_id;
        booking.request_discount(discount, now).unwrap();
        (booking, request_id)
    }

    fn not_held(now: DateTime<Utc>) -> [Booking; 3] {
        let (mut confirmed, request_id) = awaiting(1_000, now);
        confirmed.apply_discount(request_id, 5).unwrap();
        confirmed.confirm(now).unwrap();
        let (mut cancelled, _) = awaiting(1_000, now);
        cancelled.cancel_by_owner(now);
        [pending_booking(), confirmed, cancelled]
    }

    #[test]
    fn a_discount_is_requested_only_for_a_valid_amount_on_an_open_priced_hold() {
        assert!(Discount::request(MIN_DISCOUNT_STARS).is_ok());
        assert!(Discount::request(MAX_DISCOUNT_STARS).is_ok());
        for stars in [i64::MIN, 0, MAX_DISCOUNT_STARS + 1] {
            assert!(
                matches!(Discount::request(stars), Err(BookingError::InvalidStars)),
                "{stars}"
            );
        }

        let now = Utc::now();
        let refusal = |mut booking: Booking, at: DateTime<Utc>| {
            let before = booking.discount.clone();
            let error = booking
                .request_discount(Discount::request(20).unwrap(), at)
                .unwrap_err();
            assert_eq!(booking.discount, before, "{error}");
            error
        };
        for booking in not_held(now) {
            assert!(matches!(refusal(booking, now), BookingError::NotHeld));
        }
        assert!(matches!(
            refusal(held(Some(1_000), now), now + TimeDelta::minutes(10)),
            BookingError::HoldExpired
        ));
        for subtotal in [None, Some(0)] {
            assert!(matches!(
                refusal(held(subtotal, now), now),
                BookingError::NoPrice
            ));
        }
        let (mut booking, request_id) = awaiting(1_000, now);
        assert!(matches!(
            refusal(booking.clone(), now),
            BookingError::DiscountPending
        ));
        let mut applied = booking.clone();
        applied.apply_discount(request_id, 5).unwrap();
        assert!(matches!(
            refusal(applied, now),
            BookingError::DiscountAlreadyApplied
        ));

        booking.reject_discount(request_id, "insufficient_stars");
        let retry = Discount::request(10).unwrap();
        booking.request_discount(retry.clone(), now).unwrap();
        assert_eq!(booking.discount, Some(retry));
    }

    #[test]
    fn only_the_answer_to_the_pending_request_of_a_held_booking_changes_the_discount() {
        let now = Utc::now();
        let (booking, request_id) = awaiting(1_000, now);

        let mut rejected = booking.clone();
        assert!(rejected.reject_discount(request_id, "tier_limit"));
        let discount = rejected.discount.clone().unwrap();
        assert_eq!(discount.status, DiscountStatus::Rejected);
        assert_eq!(discount.reason.as_deref(), Some("tier_limit"));
        assert_eq!(rejected.total_minor(), Some(1_000));
        assert!(rejected.confirm(now).unwrap());

        let mut applied = booking.clone();
        assert!(applied.apply_discount(request_id, 10).unwrap());

        let mut confirmed = booking.clone();
        confirmed.status = BookingStatus::Confirmed;
        let mut cancelled = booking.clone();
        cancelled.cancel_by_owner(now);
        let stale = [
            (booking.clone(), Uuid::new_v4()),
            (confirmed, request_id),
            (cancelled, request_id),
            (applied, request_id),
            (rejected, request_id),
            (held(Some(1_000), now), request_id),
        ];
        for (mut booking, answered) in stale {
            let before = booking.discount.clone();
            assert!(!booking.apply_discount(answered, 25).unwrap());
            assert!(!booking.reject_discount(answered, "booking_closed"));
            assert_eq!(booking.discount, before);
        }

        for percent in [-1, 101] {
            let mut untouched = booking.clone();
            assert!(matches!(
                untouched.apply_discount(request_id, percent),
                Err(BookingError::InvalidDiscountPercent(p)) if p == i64::from(percent)
            ));
            assert_eq!(untouched.discount, booking.discount);
        }
    }

    #[test]
    fn the_discount_is_rounded_down_without_overflow_and_a_cancelled_booking_ignores_it() {
        let now = Utc::now();
        for (subtotal, percent, off) in [
            (999, 5, 49),
            (19, 5, 0),
            (1_000, 0, 0),
            (i64::MAX, 5, 461_168_601_842_738_790),
            (i64::MAX, 25, 2_305_843_009_213_693_951),
            (i64::MAX, 100, i64::MAX),
        ] {
            let (mut booking, request_id) = awaiting(subtotal, now);
            assert_eq!(booking.total_minor(), Some(subtotal));

            assert!(booking.apply_discount(request_id, percent).unwrap());

            let discount = booking.visible_discount().unwrap();
            assert_eq!(discount.status, DiscountStatus::Applied);
            assert_eq!(discount.percent, Some(percent));
            assert_eq!(discount.discount_minor, Some(off), "{subtotal} {percent}");
            assert_eq!(booking.total_minor(), Some(subtotal - off));

            booking.cancel_by_owner(now);
            assert_eq!(booking.visible_discount(), None);
            assert_eq!(booking.total_minor(), Some(subtotal));
        }
    }

    #[test]
    fn withdrawing_clears_any_discount_and_names_the_request_only_if_stars_may_be_spent() {
        let now = Utc::now();
        let (pending, request_id) = awaiting(1_000, now);
        let mut applied = pending.clone();
        applied.apply_discount(request_id, 10).unwrap();
        let mut rejected = pending.clone();
        rejected.reject_discount(request_id, "tier_limit");

        for (mut booking, announced) in [
            (pending, Some(request_id)),
            (applied, Some(request_id)),
            (rejected, None),
            (held(Some(1_000), now), None),
        ] {
            assert_eq!(booking.withdraw_discount().unwrap(), announced);
            assert_eq!(booking.discount, None);
            assert_eq!(booking.total_minor(), Some(1_000));
        }

        for mut booking in not_held(now) {
            let before = booking.discount.clone();
            assert!(matches!(
                booking.withdraw_discount(),
                Err(BookingError::NotHeld)
            ));
            assert_eq!(booking.discount, before);
        }
    }

    #[test]
    fn a_pending_discount_blocks_confirming_until_it_is_answered_or_the_hold_expires() {
        let now = Utc::now();
        let (mut booking, request_id) = awaiting(1_000, now);

        assert!(matches!(
            booking.confirm(now),
            Err(BookingError::DiscountPending)
        ));
        assert_eq!(booking.status, BookingStatus::Held);
        assert!(matches!(
            booking.confirm(now + TimeDelta::minutes(10)),
            Err(BookingError::HoldExpired)
        ));

        booking.apply_discount(request_id, 10).unwrap();
        assert!(booking.confirm(now).unwrap());
        assert_eq!(booking.total_minor(), Some(900));
    }
}
