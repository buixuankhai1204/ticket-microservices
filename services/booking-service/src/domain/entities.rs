use chrono::{DateTime, TimeDelta, Utc};
use uuid::Uuid;

use super::discount::{Discount, DiscountStatus};
use super::errors::{BookingError, CheckInRefusal};
use super::events::{
    REASON_ADMIN_CANCELLED, REASON_EVENT_CANCELLED, REASON_HOLD_EXPIRED, REASON_USER_CANCELLED,
};

pub const MAX_SEATS_PER_USER_PER_EVENT: usize = 10;
pub const MAX_SEATS_PER_BOOKING: usize = MAX_SEATS_PER_USER_PER_EVENT;
pub const MAX_CANCEL_NOTE_CHARS: usize = 500;

#[derive(Debug, Clone)]
pub struct CancelNote(String);

impl CancelNote {
    pub fn parse(raw: &str) -> Result<Self, BookingError> {
        let note = raw.trim();
        if note.is_empty() || note.chars().count() > MAX_CANCEL_NOTE_CHARS || note.contains('\0') {
            return Err(BookingError::InvalidCancelNote);
        }
        Ok(Self(note.to_string()))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BookingStatus {
    Pending,
    Held,
    Confirmed,
    Cancelled,
}

impl BookingStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            BookingStatus::Pending => "pending",
            BookingStatus::Held => "held",
            BookingStatus::Confirmed => "confirmed",
            BookingStatus::Cancelled => "cancelled",
        }
    }

    pub fn parse(raw: &str) -> Result<Self, BookingError> {
        match raw {
            "pending" => Ok(BookingStatus::Pending),
            "held" => Ok(BookingStatus::Held),
            "confirmed" => Ok(BookingStatus::Confirmed),
            "cancelled" => Ok(BookingStatus::Cancelled),
            other => Err(BookingError::InvalidStatus(other.to_string())),
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AdminRecord {
    pub cancelled_by: Option<Uuid>,
    pub cancel_note: Option<String>,
    pub checked_in_at: Option<DateTime<Utc>>,
    pub checked_in_by: Option<Uuid>,
}

#[derive(Debug, Clone)]
pub struct Booking {
    pub id: Uuid,
    pub user_id: Uuid,
    pub event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub status: BookingStatus,
    pub failure_reason: Option<String>,
    pub hold_expires_at: Option<DateTime<Utc>>,
    pub subtotal_minor: Option<i64>,
    pub discount: Option<Discount>,
    pub admin: AdminRecord,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub reap_quarantined: bool,
    pub payment_requested_at: Option<DateTime<Utc>>,
}

impl Booking {
    pub fn request(
        user_id: Uuid,
        event_id: Uuid,
        seat_ids: Vec<Uuid>,
    ) -> Result<Self, BookingError> {
        if seat_ids.is_empty() {
            return Err(BookingError::NoSeats);
        }
        if seat_ids.len() > MAX_SEATS_PER_BOOKING {
            return Err(BookingError::TooManySeats(MAX_SEATS_PER_BOOKING));
        }
        let mut deduped = seat_ids.clone();
        deduped.sort();
        deduped.dedup();
        if deduped.len() != seat_ids.len() {
            return Err(BookingError::DuplicateSeats);
        }

        let now = Utc::now();
        Ok(Self {
            id: Uuid::new_v4(),
            user_id,
            event_id,
            seat_ids,
            status: BookingStatus::Pending,
            failure_reason: None,
            hold_expires_at: None,
            subtotal_minor: None,
            discount: None,
            admin: AdminRecord::default(),
            created_at: now,
            updated_at: now,
            reap_quarantined: false,
            payment_requested_at: None,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub fn from_persisted(
        id: Uuid,
        user_id: Uuid,
        event_id: Uuid,
        seat_ids: Vec<Uuid>,
        status: BookingStatus,
        failure_reason: Option<String>,
        hold_expires_at: Option<DateTime<Utc>>,
        subtotal_minor: Option<i64>,
        discount: Option<Discount>,
        admin: AdminRecord,
        created_at: DateTime<Utc>,
        updated_at: DateTime<Utc>,
    ) -> Self {
        Self {
            id,
            user_id,
            event_id,
            seat_ids,
            status,
            failure_reason,
            hold_expires_at,
            subtotal_minor,
            discount,
            admin,
            created_at,
            updated_at,
            reap_quarantined: false,
            payment_requested_at: None,
        }
    }

    pub fn hold(&mut self, now: DateTime<Utc>, ttl: TimeDelta) -> Result<(), BookingError> {
        match self.status {
            BookingStatus::Pending => {
                self.status = BookingStatus::Held;
                self.hold_expires_at = Some(now + ttl);
                self.updated_at = now;
                Ok(())
            }
            BookingStatus::Held | BookingStatus::Confirmed => Ok(()),
            BookingStatus::Cancelled => Err(BookingError::AlreadyTerminal),
        }
    }

    pub fn confirm(&mut self, now: DateTime<Utc>) -> Result<bool, BookingError> {
        match self.status {
            BookingStatus::Held if self.hold_expired(now) => Err(BookingError::HoldExpired),
            BookingStatus::Held if self.discount_pending() => Err(BookingError::DiscountPending),
            BookingStatus::Held => {
                self.status = BookingStatus::Confirmed;
                self.hold_expires_at = None;
                self.updated_at = now;
                Ok(true)
            }
            BookingStatus::Confirmed => Ok(false),
            BookingStatus::Pending => Err(BookingError::NotAwaitingConfirmation),
            BookingStatus::Cancelled => Err(BookingError::AlreadyTerminal),
        }
    }

    pub fn checkout(&mut self, now: DateTime<Utc>) -> Result<Option<i64>, BookingError> {
        if self.status != BookingStatus::Held {
            return Err(BookingError::NotHeld);
        }
        if self.hold_expired(now) {
            return Err(BookingError::HoldExpired);
        }
        if self.payment_requested_at.is_some() {
            return Ok(None);
        }
        if self.discount_pending() {
            return Err(BookingError::DiscountPending);
        }
        let total = self.total_minor().filter(|total| *total > 0);
        let Some(total) = total else {
            return Err(BookingError::NoPrice);
        };
        self.payment_requested_at = Some(now);
        self.updated_at = now;
        Ok(Some(total))
    }

    pub fn payment_required(&self, payments_enabled: bool, now: DateTime<Utc>) -> bool {
        payments_enabled
            && self.status == BookingStatus::Held
            && !self.hold_expired(now)
            && !self.discount_pending()
            && self.total_minor().is_some_and(|total| total > 0)
    }

    pub fn expire_hold(&mut self, now: DateTime<Utc>) -> bool {
        if self.status != BookingStatus::Held || !self.hold_expired(now) {
            return false;
        }
        self.status = BookingStatus::Cancelled;
        self.failure_reason = Some(REASON_HOLD_EXPIRED.to_string());
        self.hold_expires_at = None;
        self.updated_at = now;
        true
    }

    pub fn hold_seconds_remaining(&self, now: DateTime<Utc>) -> Option<i64> {
        self.hold_expires_at
            .map(|expires_at| (expires_at - now).num_seconds().max(0))
    }

    pub(super) fn hold_expired(&self, now: DateTime<Utc>) -> bool {
        self.hold_expires_at
            .is_none_or(|expires_at| now >= expires_at)
    }

    fn discount_pending(&self) -> bool {
        self.discount
            .as_ref()
            .is_some_and(|discount| discount.status == DiscountStatus::Pending)
    }

    pub fn ensure_within_seat_limit(&self, seats_already_held: i64) -> Result<(), BookingError> {
        let total = seats_already_held.saturating_add(self.seat_ids.len() as i64);
        if total > MAX_SEATS_PER_USER_PER_EVENT as i64 {
            return Err(BookingError::SeatLimitReached {
                limit: MAX_SEATS_PER_USER_PER_EVENT,
                held: seats_already_held,
            });
        }
        Ok(())
    }

    pub fn cancel_by_owner(&mut self, now: DateTime<Utc>) -> bool {
        self.end_open(REASON_USER_CANCELLED, now)
    }

    pub fn cancel_for_event(&mut self, now: DateTime<Utc>) -> bool {
        self.end_open(REASON_EVENT_CANCELLED, now)
    }

    pub fn cancel_by_admin(
        &mut self,
        admin_id: Uuid,
        note: CancelNote,
        now: DateTime<Utc>,
    ) -> Result<(), BookingError> {
        if !self.end_open(REASON_ADMIN_CANCELLED, now) {
            return Err(BookingError::AlreadyTerminal);
        }
        self.admin.cancelled_by = Some(admin_id);
        self.admin.cancel_note = Some(note.0);
        Ok(())
    }

    pub fn check_in(
        &mut self,
        event_id: Uuid,
        admin_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<(), CheckInRefusal> {
        if self.status != BookingStatus::Confirmed {
            return Err(CheckInRefusal::NotConfirmed);
        }
        if self.event_id != event_id {
            return Err(CheckInRefusal::WrongEvent);
        }
        if let Some(at) = self.admin.checked_in_at {
            return Err(CheckInRefusal::AlreadyCheckedIn(at));
        }
        self.admin.checked_in_at = Some(now);
        self.admin.checked_in_by = Some(admin_id);
        self.updated_at = now;
        Ok(())
    }

    fn end_open(&mut self, reason: &str, now: DateTime<Utc>) -> bool {
        if self.status == BookingStatus::Cancelled {
            return false;
        }
        self.status = BookingStatus::Cancelled;
        self.failure_reason = Some(reason.to_string());
        self.hold_expires_at = None;
        self.updated_at = now;
        true
    }

    pub fn cancel(&mut self, reason: impl Into<String>) -> Result<(), BookingError> {
        match self.status {
            BookingStatus::Pending | BookingStatus::Held => {
                self.status = BookingStatus::Cancelled;
                self.hold_expires_at = None;
                self.failure_reason = Some(reason.into());
                self.updated_at = Utc::now();
                Ok(())
            }
            BookingStatus::Cancelled => Ok(()),
            BookingStatus::Confirmed => Err(BookingError::AlreadyTerminal),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seats(n: usize) -> Vec<Uuid> {
        (0..n).map(|_| Uuid::new_v4()).collect()
    }

    fn pending() -> Booking {
        Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(1)).unwrap()
    }

    fn confirmed_booking() -> Booking {
        let now = Utc::now();
        let mut booking = pending();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.confirm(now).unwrap();
        booking
    }

    #[test]
    fn request_rejects_duplicate_seats_and_enforces_the_cap_boundary() {
        let dup = Uuid::new_v4();
        let err = Booking::request(
            Uuid::new_v4(),
            Uuid::new_v4(),
            vec![dup, Uuid::new_v4(), dup],
        )
        .unwrap_err();
        assert!(matches!(err, BookingError::DuplicateSeats));

        assert!(
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(MAX_SEATS_PER_BOOKING)).is_ok()
        );
        let err = Booking::request(
            Uuid::new_v4(),
            Uuid::new_v4(),
            seats(MAX_SEATS_PER_BOOKING + 1),
        )
        .unwrap_err();
        assert!(matches!(err, BookingError::TooManySeats(n) if n == MAX_SEATS_PER_BOOKING));
    }

    #[test]
    fn a_hold_can_be_confirmed_until_the_instant_it_expires_and_not_after() {
        let now = Utc::now();
        let ttl = TimeDelta::minutes(10);
        let last_moment = now + ttl - TimeDelta::milliseconds(1);

        let mut booking = pending();
        assert!(matches!(
            booking.confirm(now),
            Err(BookingError::NotAwaitingConfirmation)
        ));
        booking.hold(now, ttl).unwrap();
        booking.hold(now + ttl, ttl).unwrap();
        assert_eq!(booking.hold_expires_at, Some(now + ttl));
        assert_eq!(booking.hold_seconds_remaining(now), Some(600));
        assert_eq!(booking.hold_seconds_remaining(now + ttl + ttl), Some(0));

        let mut late = booking.clone();
        assert!(!late.expire_hold(last_moment));
        assert!(matches!(
            late.confirm(now + ttl),
            Err(BookingError::HoldExpired)
        ));
        assert!(late.expire_hold(now + ttl));
        assert_eq!(late.failure_reason.as_deref(), Some("hold_expired"));
        assert_eq!(late.hold_expires_at, None);

        assert!(booking.confirm(last_moment).unwrap());
        assert!(!booking.confirm(now + ttl).unwrap());
        assert!(!booking.expire_hold(now + ttl));
        assert_eq!(booking.status, BookingStatus::Confirmed);
    }

    #[test]
    fn cancel_is_idempotent_keeps_the_first_reason_and_refuses_a_confirmed_booking() {
        let mut booking = pending();
        booking.cancel("seat_unavailable").unwrap();
        booking.cancel("reservation_timeout").unwrap();
        assert_eq!(booking.status, BookingStatus::Cancelled);
        assert_eq!(booking.failure_reason.as_deref(), Some("seat_unavailable"));

        let mut confirmed = confirmed_booking();
        assert!(matches!(
            confirmed.cancel("too_late").unwrap_err(),
            BookingError::AlreadyTerminal
        ));
    }

    #[test]
    fn the_seat_limit_counts_what_the_user_already_holds() {
        let booking = Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(3)).unwrap();

        assert!(booking.ensure_within_seat_limit(0).is_ok());
        assert!(booking.ensure_within_seat_limit(7).is_ok());
        assert!(matches!(
            booking.ensure_within_seat_limit(8),
            Err(BookingError::SeatLimitReached { limit: 10, held: 8 })
        ));
    }

    #[test]
    fn an_owner_or_a_cancelled_event_ends_any_open_booking_but_a_cancelled_one_keeps_its_reason() {
        let now = Utc::now();
        let mut held = pending();
        held.hold(now, TimeDelta::minutes(10)).unwrap();
        type End = fn(&mut Booking, DateTime<Utc>) -> bool;
        let ends: [(End, &str); 2] = [
            (Booking::cancel_by_owner, "user_cancelled"),
            (Booking::cancel_for_event, "event_cancelled"),
        ];
        for (end, reason) in ends {
            for mut booking in [pending(), held.clone(), confirmed_booking()] {
                assert!(end(&mut booking, now));
                assert_eq!(booking.status, BookingStatus::Cancelled);
                assert_eq!(booking.failure_reason.as_deref(), Some(reason));
                assert_eq!(booking.hold_expires_at, None);
            }

            let mut failed = pending();
            failed.cancel("seat_unavailable").unwrap();
            assert!(!end(&mut failed, now));
            assert_eq!(failed.failure_reason.as_deref(), Some("seat_unavailable"));
        }
    }

    #[test]
    fn an_admin_cancels_an_open_booking_once_with_a_note_of_one_to_five_hundred_characters() {
        for blank_or_long in ["", "  \n ", "a\0b", &"é".repeat(501)] {
            assert!(matches!(
                CancelNote::parse(blank_or_long),
                Err(BookingError::InvalidCancelNote)
            ));
        }
        assert!(CancelNote::parse(&"é".repeat(500)).is_ok());

        let now = Utc::now();
        let admin = Uuid::new_v4();
        let mut booking = confirmed_booking();
        let note = CancelNote::parse("  asked by phone ").unwrap();
        booking.cancel_by_admin(admin, note.clone(), now).unwrap();
        assert!(matches!(
            booking.cancel_by_admin(Uuid::new_v4(), note, now),
            Err(BookingError::AlreadyTerminal)
        ));
        assert_eq!(booking.failure_reason.as_deref(), Some("admin_cancelled"));
        assert_eq!(booking.admin.cancelled_by, Some(admin));
        assert_eq!(booking.admin.cancel_note.as_deref(), Some("asked by phone"));
    }

    #[test]
    fn check_in_admits_a_confirmed_booking_of_this_event_exactly_once() {
        let now = Utc::now();
        let later = now + TimeDelta::minutes(1);
        let admin = Uuid::new_v4();
        let mut booking = confirmed_booking();
        let event = booking.event_id;

        assert_eq!(
            pending().check_in(event, admin, now),
            Err(CheckInRefusal::NotConfirmed)
        );
        assert_eq!(
            booking.check_in(Uuid::new_v4(), admin, now),
            Err(CheckInRefusal::WrongEvent)
        );
        assert_eq!(booking.admin, AdminRecord::default());
        assert_eq!(booking.check_in(event, admin, now), Ok(()));
        assert_eq!(
            booking.check_in(event, Uuid::new_v4(), later),
            Err(CheckInRefusal::AlreadyCheckedIn(now))
        );
        assert_eq!(booking.admin.checked_in_at, Some(now));
        assert_eq!(booking.admin.checked_in_by, Some(admin));

        booking.cancel_by_owner(later);
        assert_eq!(
            booking.check_in(event, admin, later),
            Err(CheckInRefusal::NotConfirmed)
        );
    }
    fn priced_hold(now: DateTime<Utc>, subtotal: Option<i64>) -> Booking {
        let mut booking = pending();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.subtotal_minor = subtotal;
        booking
    }

    #[test]
    fn checkout_returns_the_payable_total_once_then_none_and_refuses_discount_changes() {
        let now = Utc::now();
        let mut booking = priced_hold(now, Some(1_000));
        assert_eq!(booking.checkout(now).unwrap(), Some(1_000));
        assert_eq!(booking.payment_requested_at, Some(now));
        assert_eq!(booking.checkout(now).unwrap(), None);
        assert!(matches!(
            booking.request_discount(Discount::request(5).unwrap(), now),
            Err(BookingError::CheckoutStarted)
        ));
        assert_eq!(booking.withdraw_discount().unwrap(), None);
        let mut with_answer = priced_hold(now, Some(1_000));
        with_answer.payment_requested_at = Some(now);
        let mut rejected = Discount::request(5).unwrap();
        rejected.status = crate::domain::DiscountStatus::Rejected;
        with_answer.discount = Some(rejected);
        assert_eq!(with_answer.withdraw_discount().unwrap(), None);
        let mut applied = Discount::request(5).unwrap();
        applied.status = crate::domain::DiscountStatus::Applied;
        with_answer.discount = Some(applied);
        assert!(matches!(
            with_answer.withdraw_discount(),
            Err(BookingError::CheckoutStarted)
        ));

        let at_expiry = now + TimeDelta::minutes(10);
        assert!(matches!(
            priced_hold(now, Some(1_000)).checkout(at_expiry),
            Err(BookingError::HoldExpired)
        ));
        assert!(matches!(
            pending().checkout(now),
            Err(BookingError::NotHeld)
        ));
        assert!(matches!(
            confirmed_booking().checkout(now),
            Err(BookingError::NotHeld)
        ));
        assert!(matches!(
            priced_hold(now, None).checkout(now),
            Err(BookingError::NoPrice)
        ));
        assert!(matches!(
            priced_hold(now, Some(0)).checkout(now),
            Err(BookingError::NoPrice)
        ));

        let mut awaiting = priced_hold(now, Some(1_000));
        awaiting
            .request_discount(Discount::request(5).unwrap(), now)
            .unwrap();
        assert!(matches!(
            awaiting.checkout(now),
            Err(BookingError::DiscountPending)
        ));
    }

    #[test]
    fn a_booking_needs_payment_only_while_payments_are_on_and_the_total_is_above_zero() {
        let now = Utc::now();
        assert!(priced_hold(now, Some(1)).payment_required(true, now));
        assert!(!priced_hold(now, Some(1)).payment_required(false, now));
        assert!(!priced_hold(now, Some(0)).payment_required(true, now));
        assert!(!priced_hold(now, None).payment_required(true, now));
        let later = now + TimeDelta::minutes(11);
        assert!(!priced_hold(now, Some(1)).payment_required(true, later));
        let mut confirmed = priced_hold(now, Some(1));
        confirmed.confirm(now).unwrap();
        assert!(!confirmed.payment_required(true, now));
    }
}
