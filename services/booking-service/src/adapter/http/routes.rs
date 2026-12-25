use std::sync::Arc;

use axum::routing::{get, post};
use axum::Router;

use super::handlers::{
    admin_booking_summary, admin_cancel_booking, admin_get_booking, admin_list_bookings,
    cancel_own_booking, check_in_booking, checkout_booking, confirm_booking, create_booking,
    get_booking, healthz, list_bookings, readyz, request_discount, withdraw_discount, AppState,
};

pub fn build_router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/healthz", get(healthz))
        .route("/readyz", get(readyz))
        .route("/api/v1/bookings", get(list_bookings).post(create_booking))
        .route("/api/v1/bookings/{id}", get(get_booking))
        .route("/api/v1/bookings/{id}/cancel", post(cancel_own_booking))
        .route("/api/v1/bookings/{id}/checkout", post(checkout_booking))
        .route("/api/v1/bookings/{id}/confirm", post(confirm_booking))
        .route(
            "/api/v1/bookings/{id}/discount",
            post(request_discount).delete(withdraw_discount),
        )
        .route("/api/v1/admin/bookings", get(admin_list_bookings))
        .route("/api/v1/admin/bookings/summary", get(admin_booking_summary))
        .route("/api/v1/admin/bookings/{id}", get(admin_get_booking))
        .route(
            "/api/v1/admin/bookings/{id}/cancel",
            post(admin_cancel_booking),
        )
        .route(
            "/api/v1/admin/bookings/{id}/check-in",
            post(check_in_booking),
        )
        .with_state(state)
}
