use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

use super::dto::{
    AdminBookingResponse, AdminCancelRequest, BookingResponse, BookingSummaryResponse,
    CheckInRefusedResponse, CheckInRequest, CreateBookingRequest, DiscountResponse, ErrorResponse,
    PaginatedAdminBookingsResponse, PaginatedBookingsResponse, PaginationMeta,
    RequestDiscountRequest, StatusCountsResponse,
};
use super::handlers;

#[derive(OpenApi)]
#[openapi(
    paths(
        handlers::create_booking,
        handlers::cancel_own_booking,
        handlers::checkout_booking,
        handlers::confirm_booking,
        handlers::get_booking,
        handlers::list_bookings,
        handlers::request_discount,
        handlers::withdraw_discount,
        handlers::admin_list_bookings,
        handlers::admin_booking_summary,
        handlers::admin_get_booking,
        handlers::admin_cancel_booking,
        handlers::check_in_booking
    ),
    components(schemas(
        CreateBookingRequest,
        RequestDiscountRequest,
        BookingResponse,
        DiscountResponse,
        PaginatedBookingsResponse,
        PaginationMeta,
        AdminBookingResponse,
        PaginatedAdminBookingsResponse,
        BookingSummaryResponse,
        StatusCountsResponse,
        AdminCancelRequest,
        CheckInRequest,
        CheckInRefusedResponse,
        ErrorResponse
    )),
    modifiers(&SecurityAddon)
)]
pub struct ApiDoc;

struct SecurityAddon;

impl Modify for SecurityAddon {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        if let Some(components) = openapi.components.as_mut() {
            components.add_security_scheme(
                "bearer_auth",
                SecurityScheme::Http(
                    HttpBuilder::new()
                        .scheme(HttpAuthScheme::Bearer)
                        .bearer_format("JWT")
                        .build(),
                ),
            );
        }
    }
}
