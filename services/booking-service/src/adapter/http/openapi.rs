use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

use super::dto::{
    BookingResponse, CreateBookingRequest, DiscountResponse, ErrorResponse,
    PaginatedBookingsResponse, PaginationMeta, RequestDiscountRequest,
};
use super::handlers;

#[derive(OpenApi)]
#[openapi(
    paths(
        handlers::create_booking,
        handlers::cancel_own_booking,
        handlers::confirm_booking,
        handlers::get_booking,
        handlers::list_bookings,
        handlers::request_discount,
        handlers::withdraw_discount
    ),
    components(schemas(
        CreateBookingRequest,
        RequestDiscountRequest,
        BookingResponse,
        DiscountResponse,
        PaginatedBookingsResponse,
        PaginationMeta,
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
