use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::{Booking, BookingSummary, CheckInRefusal, Discount, Pagination};

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateBookingRequest {
    pub event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct RequestDiscountRequest {
    pub stars: i64,
}

#[derive(Deserialize, ToSchema)]
pub struct AdminCancelRequest {
    pub note: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CheckInRequest {
    pub event_id: Uuid,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct DiscountResponse {
    pub status: String,
    pub stars: i64,
    pub percent: Option<i32>,
    pub discount_minor: Option<i64>,
    pub reason: Option<String>,
}

impl From<&Discount> for DiscountResponse {
    fn from(discount: &Discount) -> Self {
        Self {
            status: discount.status.as_str().to_string(),
            stars: discount.stars,
            percent: discount.percent,
            discount_minor: discount.discount_minor,
            reason: discount.reason.clone(),
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct BookingResponse {
    pub id: Uuid,
    pub user_id: Uuid,
    pub event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
    pub status: String,
    pub failure_reason: Option<String>,
    pub hold_expires_at: Option<DateTime<Utc>>,
    pub hold_seconds_remaining: Option<i64>,
    pub subtotal_minor: Option<i64>,
    pub total_minor: Option<i64>,
    pub payment_required: bool,
    pub discount: Option<DiscountResponse>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl BookingResponse {
    pub fn new(booking: &Booking, payments_enabled: bool) -> Self {
        Self {
            id: booking.id,
            user_id: booking.user_id,
            event_id: booking.event_id,
            seat_ids: booking.seat_ids.clone(),
            status: booking.status.as_str().to_string(),
            failure_reason: booking.failure_reason.clone(),
            hold_expires_at: booking.hold_expires_at,
            hold_seconds_remaining: booking.hold_seconds_remaining(Utc::now()),
            subtotal_minor: booking.subtotal_minor,
            total_minor: booking.total_minor(),
            payment_required: booking.payment_required(payments_enabled, Utc::now()),
            discount: booking.visible_discount().map(DiscountResponse::from),
            created_at: booking.created_at,
            updated_at: booking.updated_at,
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PaginationMeta {
    pub limit: i64,
    pub offset: i64,
    pub total: i64,
    pub has_more: bool,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PaginatedBookingsResponse {
    pub data: Vec<BookingResponse>,
    pub pagination: PaginationMeta,
}

impl PaginatedBookingsResponse {
    pub fn new(
        bookings: &[Booking],
        pagination: &Pagination,
        total: i64,
        payments_enabled: bool,
    ) -> Self {
        let data: Vec<BookingResponse> = bookings
            .iter()
            .map(|booking| BookingResponse::new(booking, payments_enabled))
            .collect();
        let has_more = pagination.has_more(data.len(), total);
        Self {
            data,
            pagination: PaginationMeta {
                limit: pagination.limit,
                offset: pagination.offset,
                total,
                has_more,
            },
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct AdminBookingResponse {
    #[serde(flatten)]
    pub booking: BookingResponse,
    pub cancelled_by: Option<Uuid>,
    pub cancel_note: Option<String>,
    pub checked_in_at: Option<DateTime<Utc>>,
    pub checked_in_by: Option<Uuid>,
}

impl AdminBookingResponse {
    pub fn new(booking: &Booking, payments_enabled: bool) -> Self {
        Self {
            booking: BookingResponse::new(booking, payments_enabled),
            cancelled_by: booking.admin.cancelled_by,
            cancel_note: booking.admin.cancel_note.clone(),
            checked_in_at: booking.admin.checked_in_at,
            checked_in_by: booking.admin.checked_in_by,
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PaginatedAdminBookingsResponse {
    pub data: Vec<AdminBookingResponse>,
    pub pagination: PaginationMeta,
}

impl PaginatedAdminBookingsResponse {
    pub fn new(
        bookings: &[Booking],
        pagination: &Pagination,
        total: i64,
        payments_enabled: bool,
    ) -> Self {
        let data: Vec<AdminBookingResponse> = bookings
            .iter()
            .map(|booking| AdminBookingResponse::new(booking, payments_enabled))
            .collect();
        let has_more = pagination.has_more(data.len(), total);
        Self {
            data,
            pagination: PaginationMeta {
                limit: pagination.limit,
                offset: pagination.offset,
                total,
                has_more,
            },
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct StatusCountsResponse {
    pub pending: i64,
    pub held: i64,
    pub confirmed: i64,
    pub cancelled: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct BookingSummaryResponse {
    pub by_status: StatusCountsResponse,
    pub confirmed_seats: i64,
    pub ticket_value_minor: i64,
    pub discount_minor: i64,
    pub net_minor: i64,
    pub checked_in_bookings: i64,
    pub checked_in_seats: i64,
    pub open_bookings: i64,
}

impl From<&BookingSummary> for BookingSummaryResponse {
    fn from(summary: &BookingSummary) -> Self {
        Self {
            by_status: StatusCountsResponse {
                pending: summary.by_status.pending,
                held: summary.by_status.held,
                confirmed: summary.by_status.confirmed,
                cancelled: summary.by_status.cancelled,
            },
            confirmed_seats: summary.confirmed_seats,
            ticket_value_minor: summary.ticket_value_minor,
            discount_minor: summary.discount_minor,
            net_minor: summary.net_minor(),
            checked_in_bookings: summary.checked_in_bookings,
            checked_in_seats: summary.checked_in_seats,
            open_bookings: summary.open_bookings(),
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ErrorResponse {
    pub error: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct CheckInRefusedResponse {
    pub error: String,
    pub code: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub checked_in_at: Option<DateTime<Utc>>,
}

impl From<CheckInRefusal> for CheckInRefusedResponse {
    fn from(refusal: CheckInRefusal) -> Self {
        let (code, checked_in_at) = match refusal {
            CheckInRefusal::NotConfirmed => ("not_confirmed", None),
            CheckInRefusal::WrongEvent => ("wrong_event", None),
            CheckInRefusal::AlreadyCheckedIn(at) => ("already_checked_in", Some(at)),
        };
        Self {
            error: refusal.to_string(),
            code,
            checked_in_at,
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeDelta;
    use serde_json::{json, Value};

    use super::*;

    #[test]
    fn a_response_shows_the_discount_and_its_total_until_the_booking_is_cancelled() {
        let now = Utc::now();
        let mut booking =
            Booking::request(Uuid::new_v4(), Uuid::new_v4(), vec![Uuid::new_v4()]).unwrap();
        booking.hold(now, TimeDelta::minutes(10)).unwrap();
        booking.subtotal_minor = Some(1_999);
        let discount = Discount::request(20).unwrap();
        let request_id = discount.request_id;
        booking.request_discount(discount, now).unwrap();
        booking.apply_discount(request_id, 10).unwrap();
        let shown = |booking: &Booking| {
            let body = serde_json::to_value(BookingResponse::new(booking, true)).unwrap();
            (body["total_minor"].clone(), body["discount"].clone())
        };

        assert_eq!(
            shown(&booking),
            (
                json!(1_800),
                json!({
                    "status": "applied",
                    "stars": 20,
                    "percent": 10,
                    "discount_minor": 199,
                    "reason": null
                })
            )
        );

        booking.cancel_by_owner(now);

        assert_eq!(shown(&booking), (json!(1_999), Value::Null));
    }
}
