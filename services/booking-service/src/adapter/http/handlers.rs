use std::collections::HashSet;
use std::sync::Arc;

use axum::extract::rejection::{JsonRejection, PathRejection, QueryRejection};
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use jsonwebtoken::DecodingKey;
use serde::Deserialize;
use uuid::Uuid;

use crate::domain::{Booking, BookingError, BookingFilter, Pagination, DEFAULT_LIMIT};
use crate::platform::db::DbPool;
use crate::usecase::{
    AdminGetBookingUseCase, AdminListBookingsUseCase, CancelBookingByAdminUseCase,
    CancelOwnBookingUseCase, CheckInBookingUseCase, CheckoutBookingUseCase, ConfirmBookingUseCase,
    CreateBookingInput, CreateBookingUseCase, GetBookingUseCase, ListBookingsUseCase,
    RequestDiscountUseCase, SummarizeEventBookingsUseCase, WithdrawDiscountUseCase,
};

use super::auth::{AdminUser, AuthUser};
use super::dto::{
    AdminBookingResponse, AdminCancelRequest, BookingResponse, BookingSummaryResponse,
    CheckInRefusedResponse, CheckInRequest, CreateBookingRequest, ErrorResponse,
    PaginatedAdminBookingsResponse, PaginatedBookingsResponse, RequestDiscountRequest,
};

pub struct AppState {
    pub confirm_booking: ConfirmBookingUseCase,
    pub checkout_booking: CheckoutBookingUseCase,
    pub payments_enabled: bool,
    pub cancel_own_booking: CancelOwnBookingUseCase,
    pub get_booking: GetBookingUseCase,
    pub list_bookings: ListBookingsUseCase,
    pub create_booking: CreateBookingUseCase,
    pub request_discount: RequestDiscountUseCase,
    pub withdraw_discount: WithdrawDiscountUseCase,
    pub admin_list_bookings: AdminListBookingsUseCase,
    pub admin_get_booking: AdminGetBookingUseCase,
    pub summarize_event_bookings: SummarizeEventBookingsUseCase,
    pub cancel_booking_by_admin: CancelBookingByAdminUseCase,
    pub check_in_booking: CheckInBookingUseCase,
    pub db_pool: DbPool,
    pub jwt_decoding_key: DecodingKey,
    pub jwt_issuer: String,
    pub admin_user_ids: HashSet<Uuid>,
}

fn map_error(err: BookingError) -> (StatusCode, Json<ErrorResponse>) {
    let status = match err {
        BookingError::NotFound => StatusCode::NOT_FOUND,
        BookingError::NoSeats
        | BookingError::DuplicateSeats
        | BookingError::TooManySeats(_)
        | BookingError::InvalidStars
        | BookingError::InvalidCancelNote
        | BookingError::InvalidPagination
        | BookingError::InvalidStatusFilter(_) => StatusCode::BAD_REQUEST,
        BookingError::AlreadyTerminal
        | BookingError::NotAwaitingConfirmation
        | BookingError::HoldExpired
        | BookingError::EventCancelled
        | BookingError::CheckInRefused(_)
        | BookingError::NotHeld
        | BookingError::NoPrice
        | BookingError::DiscountPending
        | BookingError::CheckoutStarted
        | BookingError::PaymentRequired
        | BookingError::DiscountAlreadyApplied
        | BookingError::SeatLimitReached { .. } => StatusCode::CONFLICT,
        BookingError::InvalidDiscountPercent(_)
        | BookingError::AnswerForAnotherUser
        | BookingError::InvalidStatus(_)
        | BookingError::InvalidDiscountStatus(_)
        | BookingError::IncompleteDiscount
        | BookingError::UnreadableBooking { .. }
        | BookingError::ClaimedRowFailed { .. }
        | BookingError::Repository { .. } => StatusCode::INTERNAL_SERVER_ERROR,
    };
    let error = if status.is_server_error() {
        tracing::error!(error = %err, "request failed");
        "internal server error".to_string()
    } else {
        err.to_string()
    };
    (status, Json(ErrorResponse { error }))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings",
    request_body = CreateBookingRequest,
    responses(
        (status = 202, description = "Booking accepted, pending seat reservation", body = BookingResponse),
        (status = 400, description = "Invalid request", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 409, description = "The caller would hold more than 10 seats for this event, or the event is cancelled (`event cancelled`)", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn create_booking(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Json(req): Json<CreateBookingRequest>,
) -> Result<(StatusCode, Json<BookingResponse>), (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .create_booking
        .execute(CreateBookingInput {
            user_id,
            event_id: req.event_id,
            seat_ids: req.seat_ids,
        })
        .await
        .map_err(map_error)?;

    Ok((
        StatusCode::ACCEPTED,
        Json(BookingResponse::new(&booking, state.payments_enabled)),
    ))
}

#[utoipa::path(
    get,
    path = "/api/v1/bookings/{id}",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "Booking found", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_booking(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .get_booking
        .execute(user_id, id)
        .await
        .map_err(map_error)?;
    Ok(Json(BookingResponse::new(&booking, state.payments_enabled)))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings/{id}/cancel",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "The booking is cancelled and its seats are being released; repeating the call changes nothing", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn cancel_own_booking(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .cancel_own_booking
        .execute(user_id, id)
        .await
        .map_err(map_error)?;
    Ok(Json(BookingResponse::new(&booking, state.payments_enabled)))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings/{id}/confirm",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "The held booking is confirmed; repeating the call on an open event changes nothing", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "The seats are not reserved yet, the hold expired, a discount is pending, the booking is cancelled, the event is cancelled (`event cancelled`) whatever the booking's status, or a priced held booking needs payment (`payment_required`)", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn confirm_booking(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .confirm_booking
        .execute(user_id, id)
        .await
        .map_err(map_error)?;
    Ok(Json(BookingResponse::new(&booking, state.payments_enabled)))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings/{id}/checkout",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 202, description = "Checkout started: the frozen amount is published to the payment service. A repeat on the same booking also answers 202 and publishes nothing more", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found or not the caller's", body = ErrorResponse),
        (status = 409, description = "The booking is not held, its hold expired, a discount is pending, it has no amount above zero, or the event is cancelled (`event cancelled`)", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn checkout_booking(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
) -> Result<(StatusCode, Json<BookingResponse>), (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .checkout_booking
        .execute(user_id, id)
        .await
        .map_err(map_error)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(BookingResponse::new(&booking, state.payments_enabled)),
    ))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings/{id}/discount",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    request_body = RequestDiscountRequest,
    responses(
        (status = 202, description = "The discount is pending until the stars are spent", body = BookingResponse),
        (status = 400, description = "Stars are not between 1 and 1000", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "The booking is not held, its hold expired, it has no price, a discount is already pending or applied, or checkout already started", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn request_discount(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
    Json(req): Json<RequestDiscountRequest>,
) -> Result<(StatusCode, Json<BookingResponse>), (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .request_discount
        .execute(user_id, id, req.stars)
        .await
        .map_err(map_error)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(BookingResponse::new(&booking, state.payments_enabled)),
    ))
}

#[utoipa::path(
    delete,
    path = "/api/v1/bookings/{id}/discount",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "The discount is removed; repeating the call changes nothing", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "The booking is not held, or checkout started and a live discount would be removed", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn withdraw_discount(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<BookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let booking = state
        .withdraw_discount
        .execute(user_id, id)
        .await
        .map_err(map_error)?;
    Ok(Json(BookingResponse::new(&booking, state.payments_enabled)))
}

#[derive(Debug, Deserialize)]
pub struct ListBookingsParams {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[utoipa::path(
    get,
    path = "/api/v1/bookings",
    params(
        ("limit" = Option<i64>, Query, description = "Page size, default 20, max 100"),
        ("offset" = Option<i64>, Query, description = "Rows to skip, default 0"),
    ),
    responses(
        (status = 200, description = "Page of the caller's bookings", body = PaginatedBookingsResponse),
        (status = 400, description = "Invalid pagination parameters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn list_bookings(
    State(state): State<Arc<AppState>>,
    AuthUser(user_id): AuthUser,
    Query(params): Query<ListBookingsParams>,
) -> Result<Json<PaginatedBookingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let pagination = Pagination::new(
        params.limit.unwrap_or(DEFAULT_LIMIT),
        params.offset.unwrap_or(0),
    )
    .map_err(map_error)?;

    let (bookings, total) = state
        .list_bookings
        .execute(user_id, pagination)
        .await
        .map_err(map_error)?;

    Ok(Json(PaginatedBookingsResponse::new(
        &bookings,
        &pagination,
        total,
        state.payments_enabled,
    )))
}

fn bad_query(rejection: QueryRejection) -> (StatusCode, Json<ErrorResponse>) {
    (
        StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: rejection.body_text(),
        }),
    )
}

fn bad_path(rejection: PathRejection) -> (StatusCode, Json<ErrorResponse>) {
    (
        StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: rejection.body_text(),
        }),
    )
}

fn bad_body(rejection: JsonRejection) -> (StatusCode, Json<ErrorResponse>) {
    (
        StatusCode::BAD_REQUEST,
        Json(ErrorResponse {
            error: rejection.body_text(),
        }),
    )
}

fn log_admin_write(
    admin_id: Uuid,
    action: &str,
    booking_id: Uuid,
    outcome: &Result<Booking, BookingError>,
) {
    let result = outcome
        .as_ref()
        .map_or_else(ToString::to_string, |_| "ok".to_string());
    tracing::info!(%admin_id, action, %booking_id, %result, "admin write");
}

#[derive(Debug, Deserialize)]
pub struct AdminListBookingsParams {
    pub event_id: Option<Uuid>,
    pub user_id: Option<Uuid>,
    pub status: Option<String>,
    pub checked_in: Option<bool>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/bookings",
    params(
        ("event_id" = Option<Uuid>, Query, description = "Only bookings for this event"),
        ("user_id" = Option<Uuid>, Query, description = "Only bookings of this user"),
        ("status" = Option<String>, Query, description = "pending, held, confirmed or cancelled"),
        ("checked_in" = Option<bool>, Query, description = "Only checked-in (true) or not checked-in (false) bookings"),
        ("limit" = Option<i64>, Query, description = "Page size, default 20, max 100"),
        ("offset" = Option<i64>, Query, description = "Rows to skip, default 0"),
    ),
    responses(
        (status = 200, description = "Page of every user's bookings, newest first", body = PaginatedAdminBookingsResponse),
        (status = 400, description = "Invalid filter or pagination parameters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in BOOKING_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn admin_list_bookings(
    _admin: AdminUser,
    State(state): State<Arc<AppState>>,
    params: Result<Query<AdminListBookingsParams>, QueryRejection>,
) -> Result<Json<PaginatedAdminBookingsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let Query(params) = params.map_err(bad_query)?;
    let pagination = Pagination::new(
        params.limit.unwrap_or(DEFAULT_LIMIT),
        params.offset.unwrap_or(0),
    )
    .map_err(map_error)?;
    let filter = BookingFilter {
        event_id: params.event_id,
        user_id: params.user_id,
        status: BookingFilter::status_from(params.status.as_deref()).map_err(map_error)?,
        checked_in: params.checked_in,
    };

    let (bookings, total) = state
        .admin_list_bookings
        .execute(filter, pagination)
        .await
        .map_err(map_error)?;

    Ok(Json(PaginatedAdminBookingsResponse::new(
        &bookings,
        &pagination,
        total,
        state.payments_enabled,
    )))
}

#[derive(Debug, Deserialize)]
pub struct BookingSummaryParams {
    pub event_id: Uuid,
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/bookings/summary",
    params(
        ("event_id" = Uuid, Query, description = "The event to summarise"),
    ),
    responses(
        (status = 200, description = "Booking counts by status and the value of the event's confirmed bookings", body = BookingSummaryResponse),
        (status = 400, description = "Missing or invalid event_id", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in BOOKING_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn admin_booking_summary(
    _admin: AdminUser,
    State(state): State<Arc<AppState>>,
    params: Result<Query<BookingSummaryParams>, QueryRejection>,
) -> Result<Json<BookingSummaryResponse>, (StatusCode, Json<ErrorResponse>)> {
    let Query(params) = params.map_err(bad_query)?;
    let summary = state
        .summarize_event_bookings
        .execute(params.event_id)
        .await
        .map_err(map_error)?;
    Ok(Json(BookingSummaryResponse::from(&summary)))
}

#[utoipa::path(
    get,
    path = "/api/v1/admin/bookings/{id}",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "Any user's booking with its cancel and check-in details", body = AdminBookingResponse),
        (status = 400, description = "The id is not a UUID", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in BOOKING_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn admin_get_booking(
    _admin: AdminUser,
    State(state): State<Arc<AppState>>,
    id: Result<Path<Uuid>, PathRejection>,
) -> Result<Json<AdminBookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let Path(id) = id.map_err(bad_path)?;
    let booking = state
        .admin_get_booking
        .execute(id)
        .await
        .map_err(map_error)?;
    Ok(Json(AdminBookingResponse::new(
        &booking,
        state.payments_enabled,
    )))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/bookings/{id}/cancel",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    request_body = AdminCancelRequest,
    responses(
        (status = 200, description = "The booking is cancelled for the customer and its seats are being released", body = AdminBookingResponse),
        (status = 400, description = "The id is not a UUID, or the note is not 1 to 500 characters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in BOOKING_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "The booking is already cancelled", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn admin_cancel_booking(
    AdminUser(admin_id): AdminUser,
    State(state): State<Arc<AppState>>,
    id: Result<Path<Uuid>, PathRejection>,
    body: Result<Json<AdminCancelRequest>, JsonRejection>,
) -> Result<Json<AdminBookingResponse>, (StatusCode, Json<ErrorResponse>)> {
    let Path(id) = id.map_err(bad_path)?;
    let Json(req) = body.map_err(bad_body)?;
    let outcome = state
        .cancel_booking_by_admin
        .execute(admin_id, id, &req.note)
        .await;
    log_admin_write(admin_id, "cancel_booking", id, &outcome);
    let booking = outcome.map_err(map_error)?;
    Ok(Json(AdminBookingResponse::new(
        &booking,
        state.payments_enabled,
    )))
}

#[utoipa::path(
    post,
    path = "/api/v1/admin/bookings/{id}/check-in",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    request_body = CheckInRequest,
    responses(
        (status = 200, description = "The booking is checked in", body = AdminBookingResponse),
        (status = 400, description = "The id or event_id is not a UUID", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in BOOKING_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "Refused with code not_confirmed, wrong_event or already_checked_in (with the earlier checked_in_at)", body = CheckInRefusedResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn check_in_booking(
    AdminUser(admin_id): AdminUser,
    State(state): State<Arc<AppState>>,
    id: Result<Path<Uuid>, PathRejection>,
    body: Result<Json<CheckInRequest>, JsonRejection>,
) -> Result<Response, (StatusCode, Json<ErrorResponse>)> {
    let Path(id) = id.map_err(bad_path)?;
    let Json(req) = body.map_err(bad_body)?;
    let outcome = state
        .check_in_booking
        .execute(admin_id, id, req.event_id)
        .await;
    log_admin_write(admin_id, "check_in_booking", id, &outcome);
    match outcome {
        Ok(booking) => {
            Ok(Json(AdminBookingResponse::new(&booking, state.payments_enabled)).into_response())
        }
        Err(BookingError::CheckInRefused(refusal)) => Ok((
            StatusCode::CONFLICT,
            Json(CheckInRefusedResponse::from(refusal)),
        )
            .into_response()),
        Err(other) => Err(map_error(other)),
    }
}

pub async fn healthz() -> StatusCode {
    StatusCode::OK
}

pub async fn readyz(State(state): State<Arc<AppState>>) -> StatusCode {
    match sqlx::query("SELECT 1").execute(&state.db_pool).await {
        Ok(_) => StatusCode::OK,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}
