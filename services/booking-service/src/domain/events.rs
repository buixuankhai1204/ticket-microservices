use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::discount::RejectionReason;

pub const REASON_SEAT_UNAVAILABLE: &str = "seat_unavailable";
pub const REASON_RESERVATION_TIMEOUT: &str = "reservation_timeout";
pub const REASON_USER_CANCELLED: &str = "user_cancelled";
pub const REASON_HOLD_EXPIRED: &str = "hold_expired";
pub const REASON_ADMIN_CANCELLED: &str = "admin_cancelled";
pub const REASON_EVENT_CANCELLED: &str = "event_cancelled";
pub const REASON_BOOKING_QUARANTINED: &str = "booking_quarantined";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookingRequested {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub requested_at: DateTime<Utc>,
}

impl BookingRequested {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        seat_ids: Vec<Uuid>,
        requested_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            ticketed_event_id,
            seat_ids,
            requested_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeatReserved {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub total_price_minor: Option<i64>,
    pub reserved_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookingHeld {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub hold_expires_at: DateTime<Utc>,
    pub occurred_at: DateTime<Utc>,
}

impl BookingHeld {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        seat_ids: Vec<Uuid>,
        hold_expires_at: DateTime<Utc>,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            ticketed_event_id,
            seat_ids,
            hold_expires_at,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookingConfirmed {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub occurred_at: DateTime<Utc>,
}

impl BookingConfirmed {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        seat_ids: Vec<Uuid>,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            ticketed_event_id,
            seat_ids,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeatReservationFailed {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub reason: String,
    pub failed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookingCancelled {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub reason: String,
    pub occurred_at: DateTime<Utc>,
}

impl BookingCancelled {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        seat_ids: Vec<Uuid>,
        reason: String,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            ticketed_event_id,
            seat_ids,
            reason,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BookingPaymentRequested {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub amount_minor: i64,
    pub currency: String,
    pub hold_expires_at: DateTime<Utc>,
    pub occurred_at: DateTime<Utc>,
}

impl BookingPaymentRequested {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        amount_minor: i64,
        currency: String,
        hold_expires_at: DateTime<Utc>,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            ticketed_event_id,
            amount_minor,
            currency,
            hold_expires_at,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StarRedemptionRequested {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub stars: i64,
    pub occurred_at: DateTime<Utc>,
}

impl StarRedemptionRequested {
    pub fn new(
        request_id: Uuid,
        booking_id: Uuid,
        user_id: Uuid,
        ticketed_event_id: Uuid,
        stars: i64,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: request_id,
            booking_id,
            user_id,
            ticketed_event_id,
            stars,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StarRedemptionWithdrawn {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub request_id: Uuid,
    pub occurred_at: DateTime<Utc>,
}

impl StarRedemptionWithdrawn {
    pub fn new(
        booking_id: Uuid,
        user_id: Uuid,
        request_id: Uuid,
        occurred_at: DateTime<Utc>,
    ) -> Self {
        Self {
            event_id: Uuid::new_v4(),
            booking_id,
            user_id,
            request_id,
            occurred_at,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StarsRedeemed {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub request_id: Uuid,
    pub stars: i64,
    pub discount_percent: i64,
    pub occurred_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StarRedemptionRejected {
    pub event_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub request_id: Uuid,
    pub stars: i64,
    pub reason: RejectionReason,
    pub occurred_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EventCancelled {
    pub event_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub reason: String,
    pub cancelled_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentSucceeded {
    pub event_id: Uuid,
    pub payment_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub amount_minor: i64,
    pub currency: String,
    pub method: String,
    pub occurred_at: DateTime<Utc>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
#[allow(clippy::enum_variant_names)]
pub enum DomainEvent {
    BookingRequested(BookingRequested),
    BookingHeld(BookingHeld),
    BookingConfirmed(BookingConfirmed),
    BookingCancelled(BookingCancelled),
    BookingPaymentRequested(BookingPaymentRequested),
    StarRedemptionRequested(StarRedemptionRequested),
    StarRedemptionWithdrawn(StarRedemptionWithdrawn),
}

impl DomainEvent {
    pub fn event_id(&self) -> Uuid {
        match self {
            DomainEvent::BookingRequested(e) => e.event_id,
            DomainEvent::BookingHeld(e) => e.event_id,
            DomainEvent::BookingConfirmed(e) => e.event_id,
            DomainEvent::BookingCancelled(e) => e.event_id,
            DomainEvent::BookingPaymentRequested(e) => e.event_id,
            DomainEvent::StarRedemptionRequested(e) => e.event_id,
            DomainEvent::StarRedemptionWithdrawn(e) => e.event_id,
        }
    }

    pub fn aggregate_id(&self) -> Uuid {
        match self {
            DomainEvent::BookingRequested(e) => e.booking_id,
            DomainEvent::BookingHeld(e) => e.booking_id,
            DomainEvent::BookingConfirmed(e) => e.booking_id,
            DomainEvent::BookingCancelled(e) => e.booking_id,
            DomainEvent::BookingPaymentRequested(e) => e.booking_id,
            DomainEvent::StarRedemptionRequested(e) => e.booking_id,
            DomainEvent::StarRedemptionWithdrawn(e) => e.booking_id,
        }
    }

    pub fn event_type(&self) -> &'static str {
        match self {
            DomainEvent::BookingRequested(_) => "BookingRequested",
            DomainEvent::BookingHeld(_) => "BookingHeld",
            DomainEvent::BookingConfirmed(_) => "BookingConfirmed",
            DomainEvent::BookingCancelled(_) => "BookingCancelled",
            DomainEvent::BookingPaymentRequested(_) => "BookingPaymentRequested",
            DomainEvent::StarRedemptionRequested(_) => "StarRedemptionRequested",
            DomainEvent::StarRedemptionWithdrawn(_) => "StarRedemptionWithdrawn",
        }
    }

    pub fn aggregate_type(&self) -> &'static str {
        match self {
            DomainEvent::BookingRequested(_) => "booking",
            DomainEvent::BookingHeld(_) => "booking",
            DomainEvent::BookingConfirmed(_) => "booking",
            DomainEvent::BookingCancelled(_) => "booking",
            DomainEvent::BookingPaymentRequested(_) => "booking",
            DomainEvent::StarRedemptionRequested(_) => "booking",
            DomainEvent::StarRedemptionWithdrawn(_) => "booking",
        }
    }

    pub fn payload(&self) -> serde_json::Value {
        match self {
            DomainEvent::BookingRequested(e) => {
                serde_json::to_value(e).expect("BookingRequested is serializable")
            }
            DomainEvent::BookingHeld(e) => {
                serde_json::to_value(e).expect("BookingHeld is serializable")
            }
            DomainEvent::BookingConfirmed(e) => {
                serde_json::to_value(e).expect("BookingConfirmed is serializable")
            }
            DomainEvent::BookingCancelled(e) => {
                serde_json::to_value(e).expect("BookingCancelled is serializable")
            }
            DomainEvent::BookingPaymentRequested(e) => {
                serde_json::to_value(e).expect("BookingPaymentRequested is serializable")
            }
            DomainEvent::StarRedemptionRequested(e) => {
                serde_json::to_value(e).expect("StarRedemptionRequested is serializable")
            }
            DomainEvent::StarRedemptionWithdrawn(e) => {
                serde_json::to_value(e).expect("StarRedemptionWithdrawn is serializable")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn ts() -> DateTime<Utc> {
        Utc.with_ymd_and_hms(2030, 5, 1, 12, 0, 0).unwrap()
    }

    fn uuids(n: usize) -> Vec<Uuid> {
        (0..n).map(|_| Uuid::new_v4()).collect()
    }

    #[test]
    fn every_event_routes_by_booking_id_with_its_own_type_and_payload() {
        let booking_id = Uuid::new_v4();
        let requested = DomainEvent::BookingRequested(BookingRequested::new(
            booking_id,
            Uuid::new_v4(),
            Uuid::new_v4(),
            uuids(2),
            ts(),
        ));
        let held = DomainEvent::BookingHeld(BookingHeld::new(
            booking_id,
            Uuid::new_v4(),
            Uuid::new_v4(),
            uuids(2),
            ts(),
            ts(),
        ));
        let confirmed = DomainEvent::BookingConfirmed(BookingConfirmed::new(
            booking_id,
            Uuid::new_v4(),
            Uuid::new_v4(),
            uuids(2),
            ts(),
        ));
        let cancelled = DomainEvent::BookingCancelled(BookingCancelled::new(
            booking_id,
            Uuid::new_v4(),
            Uuid::new_v4(),
            uuids(2),
            REASON_SEAT_UNAVAILABLE.to_string(),
            ts(),
        ));

        for (event, event_type) in [
            (&requested, "BookingRequested"),
            (&held, "BookingHeld"),
            (&confirmed, "BookingConfirmed"),
            (&cancelled, "BookingCancelled"),
        ] {
            assert_eq!(event.aggregate_id(), booking_id);
            assert_eq!(event.aggregate_type(), "booking");
            assert_eq!(event.event_type(), event_type);
            assert_eq!(event.payload()["booking_id"], booking_id.to_string());
        }
    }

    #[test]
    fn membership_answers_are_parsed_by_field_and_a_rejection_must_carry_one_of_the_five_reasons() {
        let (event_id, booking_id, user_id, request_id) = (
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
            Uuid::new_v4(),
        );
        let answer = |reason: &str| {
            serde_json::json!({
                "event_id": event_id,
                "booking_id": booking_id,
                "user_id": user_id,
                "request_id": request_id,
                "stars": 20,
                "reason": reason,
                "occurred_at": "2030-05-01T12:00:00Z",
            })
        };

        for reason in [
            "invalid_amount",
            "tier_limit",
            "insufficient_stars",
            "booking_closed",
            "already_redeemed",
        ] {
            let parsed: StarRedemptionRejected = serde_json::from_value(answer(reason)).unwrap();
            assert_eq!(parsed.reason.as_str(), reason);
            assert_eq!((parsed.request_id, parsed.stars), (request_id, 20));
        }
        for reason in ["", "TierLimit", "the user is rude"] {
            assert!(serde_json::from_value::<StarRedemptionRejected>(answer(reason)).is_err());
        }

        for percent in [25_i64, 5_000_000_000] {
            let mut redeemed = answer("");
            let fields = redeemed.as_object_mut().unwrap();
            fields.remove("reason");
            fields.insert("discount_percent".to_string(), percent.into());
            let parsed: StarsRedeemed = serde_json::from_value(redeemed).unwrap();
            assert_eq!(
                (parsed.event_id, parsed.request_id, parsed.discount_percent),
                (event_id, request_id, percent)
            );
        }
    }

    #[test]
    fn published_payloads_keep_the_snake_case_field_names_other_services_consume() {
        let (booking_id, user_id, ticketed_event_id) =
            (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        let seats = uuids(2);
        let held = BookingHeld::new(
            booking_id,
            user_id,
            ticketed_event_id,
            seats.clone(),
            ts(),
            ts(),
        );
        let confirmed =
            BookingConfirmed::new(booking_id, user_id, ticketed_event_id, seats.clone(), ts());
        let cancelled = BookingCancelled::new(
            booking_id,
            user_id,
            ticketed_event_id,
            seats.clone(),
            REASON_RESERVATION_TIMEOUT.to_string(),
            ts(),
        );
        let requested = BookingRequested::new(booking_id, user_id, ticketed_event_id, seats, ts());

        let keys = |event: DomainEvent| {
            let mut keys: Vec<String> = event
                .payload()
                .as_object()
                .unwrap()
                .keys()
                .cloned()
                .collect();
            keys.sort();
            keys
        };

        assert_eq!(
            keys(DomainEvent::BookingHeld(held)),
            [
                "booking_id",
                "event_id",
                "hold_expires_at",
                "occurred_at",
                "seat_ids",
                "ticketed_event_id",
                "user_id"
            ]
        );
        assert_eq!(
            keys(DomainEvent::BookingConfirmed(confirmed.clone())),
            [
                "booking_id",
                "event_id",
                "occurred_at",
                "seat_ids",
                "ticketed_event_id",
                "user_id"
            ]
        );
        assert_eq!(
            keys(DomainEvent::BookingCancelled(cancelled)),
            [
                "booking_id",
                "event_id",
                "occurred_at",
                "reason",
                "seat_ids",
                "ticketed_event_id",
                "user_id"
            ]
        );
        assert_eq!(
            keys(DomainEvent::BookingRequested(requested)),
            [
                "booking_id",
                "event_id",
                "requested_at",
                "seat_ids",
                "ticketed_event_id",
                "user_id"
            ]
        );
        let request_id = Uuid::new_v4();
        let star_requested = StarRedemptionRequested::new(
            request_id,
            booking_id,
            user_id,
            ticketed_event_id,
            20,
            ts(),
        );
        let star_withdrawn = StarRedemptionWithdrawn::new(booking_id, user_id, request_id, ts());

        assert_eq!(star_requested.event_id, request_id);
        assert_eq!(
            keys(DomainEvent::StarRedemptionRequested(star_requested)),
            [
                "booking_id",
                "event_id",
                "occurred_at",
                "stars",
                "ticketed_event_id",
                "user_id"
            ]
        );
        assert_eq!(
            keys(DomainEvent::StarRedemptionWithdrawn(star_withdrawn)),
            [
                "booking_id",
                "event_id",
                "occurred_at",
                "request_id",
                "user_id"
            ]
        );
        let again = BookingConfirmed::new(booking_id, user_id, ticketed_event_id, uuids(2), ts());
        assert_ne!(
            confirmed.event_id, again.event_id,
            "every event needs its own id: it is the consumers' dedupe key"
        );
    }
}
