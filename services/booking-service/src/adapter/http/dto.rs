use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::{Booking, Discount, Pagination};

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateBookingRequest {
    pub event_id: Uuid,
    pub seat_ids: Vec<Uuid>,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct RequestDiscountRequest {
    pub stars: i64,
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
    pub discount: Option<DiscountResponse>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl From<&Booking> for BookingResponse {
    fn from(booking: &Booking) -> Self {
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
    pub fn new(bookings: &[Booking], pagination: &Pagination, total: i64) -> Self {
        let data: Vec<BookingResponse> = bookings.iter().map(BookingResponse::from).collect();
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
pub struct ErrorResponse {
    pub error: String,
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
            let body = serde_json::to_value(BookingResponse::from(booking)).unwrap();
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
