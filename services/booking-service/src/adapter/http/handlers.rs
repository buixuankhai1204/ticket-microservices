use std::sync::Arc;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use jsonwebtoken::DecodingKey;
use serde::Deserialize;
use uuid::Uuid;

use crate::domain::{BookingError, Pagination, DEFAULT_LIMIT};
use crate::platform::db::DbPool;
use crate::usecase::{
    CancelOwnBookingUseCase, ConfirmBookingUseCase, CreateBookingInput, CreateBookingUseCase,
    GetBookingUseCase, ListBookingsUseCase, RequestDiscountUseCase, WithdrawDiscountUseCase,
};

use super::auth::AuthUser;
use super::dto::{
    BookingResponse, CreateBookingRequest, ErrorResponse, PaginatedBookingsResponse,
    RequestDiscountRequest,
};

pub struct AppState {
    pub confirm_booking: ConfirmBookingUseCase,
    pub cancel_own_booking: CancelOwnBookingUseCase,
    pub get_booking: GetBookingUseCase,
    pub list_bookings: ListBookingsUseCase,
    pub create_booking: CreateBookingUseCase,
    pub request_discount: RequestDiscountUseCase,
    pub withdraw_discount: WithdrawDiscountUseCase,
    pub db_pool: DbPool,
    pub jwt_decoding_key: DecodingKey,
    pub jwt_issuer: String,
}

fn map_error(err: BookingError) -> (StatusCode, Json<ErrorResponse>) {
    let status = match err {
        BookingError::NotFound => StatusCode::NOT_FOUND,
        BookingError::NoSeats
        | BookingError::DuplicateSeats
        | BookingError::TooManySeats(_)
        | BookingError::InvalidStars
        | BookingError::InvalidPagination => StatusCode::BAD_REQUEST,
        BookingError::AlreadyTerminal
        | BookingError::NotAwaitingConfirmation
        | BookingError::HoldExpired
        | BookingError::EventCancelled
        | BookingError::NotHeld
        | BookingError::NoPrice
        | BookingError::DiscountPending
        | BookingError::DiscountAlreadyApplied
        | BookingError::SeatLimitReached { .. } => StatusCode::CONFLICT,
        BookingError::InvalidDiscountPercent(_)
        | BookingError::AnswerForAnotherUser
        | BookingError::InvalidStatus(_)
        | BookingError::InvalidDiscountStatus(_)
        | BookingError::IncompleteDiscount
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

    Ok((StatusCode::ACCEPTED, Json(BookingResponse::from(&booking))))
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
    Ok(Json(BookingResponse::from(&booking)))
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
    Ok(Json(BookingResponse::from(&booking)))
}

#[utoipa::path(
    post,
    path = "/api/v1/bookings/{id}/confirm",
    params(
        ("id" = Uuid, Path, description = "Booking ID"),
    ),
    responses(
        (status = 200, description = "The held booking is confirmed; repeating the call changes nothing", body = BookingResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Booking not found", body = ErrorResponse),
        (status = 409, description = "The seats are not reserved yet, the hold expired, a discount is pending, the booking is cancelled, or the event is cancelled (`event cancelled`)", body = ErrorResponse),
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
    Ok(Json(BookingResponse::from(&booking)))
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
        (status = 409, description = "The booking is not held, its hold expired, it has no price, or a discount is already pending or applied", body = ErrorResponse),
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
    Ok((StatusCode::ACCEPTED, Json(BookingResponse::from(&booking))))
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
        (status = 409, description = "The booking is not held", body = ErrorResponse),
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
    Ok(Json(BookingResponse::from(&booking)))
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
    )))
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
