use std::collections::HashSet;
use std::sync::Arc;

use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::Json;
use jsonwebtoken::{DecodingKey, Validation};
use serde::Deserialize;
use uuid::Uuid;

use crate::domain::{Pagination, UserError, DEFAULT_LIMIT};
use crate::platform::db::DbPool;
use crate::usecase::{
    CreateSubscriptionInput, CreateSubscriptionUseCase, GetMembershipUseCase,
    GetSubscriptionUseCase, GetUserProfileUseCase, ListStarTransactionsUseCase,
    ListSubscriptionsUseCase, ListUsersUseCase, LoginUserUseCase, RegisterUserUseCase,
    RetryRenewalNowUseCase,
};

use super::auth::{AdminUser, AuthUser};
use super::dto::{
    CreateSubscriptionRequest, ErrorResponse, LoginRequest, LoginResponse, MembershipResponse,
    PaginatedStarTransactionsResponse, PaginatedSubscriptionsResponse, PaginatedUsersResponse,
    RegisterRequest, RetryRenewalResponse, SubscriptionResponse, UserResponse,
};

pub struct AppState {
    pub register_user: RegisterUserUseCase,
    pub login_user: LoginUserUseCase,
    pub get_user_profile: GetUserProfileUseCase,
    pub list_users: ListUsersUseCase,
    pub create_subscription: CreateSubscriptionUseCase,
    pub get_subscription: GetSubscriptionUseCase,
    pub list_subscriptions: ListSubscriptionsUseCase,
    pub retry_renewal_now: RetryRenewalNowUseCase,
    pub get_membership: GetMembershipUseCase,
    pub list_star_transactions: ListStarTransactionsUseCase,
    pub db_pool: DbPool,
    pub jwt_decoding_key: DecodingKey,
    pub jwt_validation: Validation,
    pub admin_user_ids: HashSet<Uuid>,
}

fn map_error(err: UserError) -> (StatusCode, Json<ErrorResponse>) {
    let status = match err {
        UserError::NotFound => StatusCode::NOT_FOUND,
        UserError::EmailAlreadyExists
        | UserError::InvalidEmail
        | UserError::InvalidPassword
        | UserError::InvalidPagination
        | UserError::InvalidSubscription(_)
        | UserError::PaymentMethodRejected => StatusCode::BAD_REQUEST,
        UserError::PaymentProviderUnavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
        UserError::InvalidCredentials => StatusCode::UNAUTHORIZED,
        UserError::TooManyLoginAttempts => StatusCode::TOO_MANY_REQUESTS,
        UserError::RenewalNotRetryable(_) => StatusCode::CONFLICT,
        UserError::Repository { .. }
        | UserError::Hashing(_)
        | UserError::Token(_)
        | UserError::BookingMismatch
        | UserError::InvalidEventNotice(_) => StatusCode::INTERNAL_SERVER_ERROR,
    };
    let error = if status.is_server_error() {
        tracing::error!(error = %err, "request failed");
        if status == StatusCode::SERVICE_UNAVAILABLE {
            "payment provider unavailable, try again later".to_string()
        } else {
            "internal server error".to_string()
        }
    } else {
        err.to_string()
    };
    (status, Json(ErrorResponse { error }))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/register",
    request_body = RegisterRequest,
    responses(
        (status = 201, description = "User registered", body = UserResponse),
        (status = 400, description = "Email already registered or invalid, or password outside 8 to 128 characters", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    )
)]
pub async fn register(
    State(state): State<Arc<AppState>>,
    Json(req): Json<RegisterRequest>,
) -> Result<(StatusCode, Json<UserResponse>), (StatusCode, Json<ErrorResponse>)> {
    let user = state
        .register_user
        .execute(req.email, req.password)
        .await
        .map_err(map_error)?;

    Ok((StatusCode::CREATED, Json(UserResponse::from(&user))))
}

#[utoipa::path(
    post,
    path = "/api/v1/auth/login",
    request_body = LoginRequest,
    responses(
        (status = 200, description = "Login successful", body = LoginResponse),
        (status = 401, description = "Invalid email or password", body = ErrorResponse),
        (status = 429, description = "Too many failed attempts for this email", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    )
)]
pub async fn login(
    State(state): State<Arc<AppState>>,
    Json(req): Json<LoginRequest>,
) -> Result<Json<LoginResponse>, (StatusCode, Json<ErrorResponse>)> {
    let token = state
        .login_user
        .execute(req.email, req.password)
        .await
        .map_err(map_error)?;

    Ok(Json(LoginResponse { token }))
}

#[utoipa::path(
    get,
    path = "/api/v1/users/{id}",
    params(
        ("id" = Uuid, Path, description = "User ID"),
    ),
    responses(
        (status = 200, description = "User found", body = UserResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "No such user, or the caller is neither that user nor an admin", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_user(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<UserResponse>, (StatusCode, Json<ErrorResponse>)> {
    if auth.user_id != id && !state.admin_user_ids.contains(&auth.user_id) {
        return Err(map_error(UserError::NotFound));
    }

    let user = state
        .get_user_profile
        .execute(id)
        .await
        .map_err(map_error)?;

    Ok(Json(UserResponse::from(&user)))
}

#[derive(Debug, Deserialize)]
pub struct PaginationParams {
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[utoipa::path(
    get,
    path = "/api/v1/users",
    params(
        ("limit" = Option<i64>, Query, description = "page size, default 20, max 100"),
        ("offset" = Option<i64>, Query, description = "rows to skip, default 0"),
    ),
    responses(
        (status = 200, description = "Page of users", body = PaginatedUsersResponse),
        (status = 400, description = "Invalid pagination parameters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 403, description = "Caller is not listed in USER_ADMIN_USER_IDS", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn list_users(
    State(state): State<Arc<AppState>>,
    _admin: AdminUser,
    Query(params): Query<PaginationParams>,
) -> Result<Json<PaginatedUsersResponse>, (StatusCode, Json<ErrorResponse>)> {
    let pagination = Pagination::new(
        params.limit.unwrap_or(DEFAULT_LIMIT),
        params.offset.unwrap_or(0),
    )
    .map_err(map_error)?;

    let (users, total) = state
        .list_users
        .execute(pagination)
        .await
        .map_err(map_error)?;

    Ok(Json(PaginatedUsersResponse::new(
        &users,
        &pagination,
        total,
    )))
}

#[utoipa::path(
    get,
    path = "/api/v1/subscriptions",
    params(
        ("limit" = Option<i64>, Query, description = "page size, default 20, max 100"),
        ("offset" = Option<i64>, Query, description = "rows to skip, default 0"),
    ),
    responses(
        (status = 200, description = "Page of the caller's subscriptions", body = PaginatedSubscriptionsResponse),
        (status = 400, description = "Invalid pagination parameters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn list_subscriptions(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Query(params): Query<PaginationParams>,
) -> Result<Json<PaginatedSubscriptionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let pagination = Pagination::new(
        params.limit.unwrap_or(DEFAULT_LIMIT),
        params.offset.unwrap_or(0),
    )
    .map_err(map_error)?;

    let (subscriptions, total) = state
        .list_subscriptions
        .execute(auth.user_id, pagination)
        .await
        .map_err(map_error)?;

    Ok(Json(PaginatedSubscriptionsResponse::new(
        &subscriptions,
        &pagination,
        total,
    )))
}

#[utoipa::path(
    post,
    path = "/api/v1/subscriptions",
    request_body = CreateSubscriptionRequest,
    responses(
        (status = 201, description = "Subscription created", body = SubscriptionResponse),
        (status = 400, description = "Invalid input, unknown plan, or a payment method the caller cannot use", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
        (status = 503, description = "The payment provider could not confirm the payment method", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn create_subscription(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Json(req): Json<CreateSubscriptionRequest>,
) -> Result<(StatusCode, Json<SubscriptionResponse>), (StatusCode, Json<ErrorResponse>)> {
    let subscription = state
        .create_subscription
        .execute(CreateSubscriptionInput {
            user_id: auth.user_id,
            plan_id: req.plan_id,
            billing_interval: req.billing_interval,
            payment_method_id: req.payment_method_id,
        })
        .await
        .map_err(map_error)?;

    Ok((
        StatusCode::CREATED,
        Json(SubscriptionResponse::from(&subscription)),
    ))
}

#[utoipa::path(
    get,
    path = "/api/v1/subscriptions/{id}",
    params(
        ("id" = Uuid, Path, description = "Subscription ID"),
    ),
    responses(
        (status = 200, description = "Subscription found", body = SubscriptionResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Subscription not found", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_subscription(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Result<Json<SubscriptionResponse>, (StatusCode, Json<ErrorResponse>)> {
    let subscription = state
        .get_subscription
        .execute(id, auth.user_id)
        .await
        .map_err(map_error)?;

    Ok(Json(SubscriptionResponse::from(&subscription)))
}

#[utoipa::path(
    post,
    path = "/api/v1/subscriptions/{id}/retry-renewal",
    params(
        ("id" = Uuid, Path, description = "Subscription ID"),
    ),
    responses(
        (status = 202, description = "Renewal queued to run on the next Job B tick", body = RetryRenewalResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 404, description = "Subscription not found", body = ErrorResponse),
        (status = 409, description = "Subscription/renewal state does not allow a retry", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn retry_renewal_now(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Path(id): Path<Uuid>,
) -> Result<(StatusCode, Json<RetryRenewalResponse>), (StatusCode, Json<ErrorResponse>)> {
    let attempt = state
        .retry_renewal_now
        .execute(id, auth.user_id)
        .await
        .map_err(map_error)?;

    Ok((
        StatusCode::ACCEPTED,
        Json(RetryRenewalResponse::from(&attempt)),
    ))
}

#[utoipa::path(
    get,
    path = "/api/v1/membership",
    responses(
        (status = 200, description = "The caller's tier and star balance", body = MembershipResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_membership(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
) -> Result<Json<MembershipResponse>, (StatusCode, Json<ErrorResponse>)> {
    let membership = state
        .get_membership
        .execute(auth.user_id)
        .await
        .map_err(map_error)?;

    Ok(Json(MembershipResponse::from(&membership)))
}

#[utoipa::path(
    get,
    path = "/api/v1/membership/transactions",
    params(
        ("limit" = Option<i64>, Query, description = "page size, default 20, max 100"),
        ("offset" = Option<i64>, Query, description = "rows to skip, default 0"),
    ),
    responses(
        (status = 200, description = "Page of the caller's star history, newest first", body = PaginatedStarTransactionsResponse),
        (status = 400, description = "Invalid pagination parameters", body = ErrorResponse),
        (status = 401, description = "Missing or invalid bearer token", body = ErrorResponse),
        (status = 500, description = "Internal server error", body = ErrorResponse),
    ),
    security(("bearer_auth" = []))
)]
pub async fn list_star_transactions(
    State(state): State<Arc<AppState>>,
    auth: AuthUser,
    Query(params): Query<PaginationParams>,
) -> Result<Json<PaginatedStarTransactionsResponse>, (StatusCode, Json<ErrorResponse>)> {
    let pagination = Pagination::new(
        params.limit.unwrap_or(DEFAULT_LIMIT),
        params.offset.unwrap_or(0),
    )
    .map_err(map_error)?;

    let (transactions, total) = state
        .list_star_transactions
        .execute(auth.user_id, pagination)
        .await
        .map_err(map_error)?;

    Ok(Json(PaginatedStarTransactionsResponse::new(
        &transactions,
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
