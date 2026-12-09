use utoipa::openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme};
use utoipa::{Modify, OpenApi};

use super::dto::{
    CreateSubscriptionRequest, ErrorResponse, LoginRequest, LoginResponse, MembershipResponse,
    NextTierResponse, PaginatedStarTransactionsResponse, PaginatedSubscriptionsResponse,
    PaginatedUsersResponse, PaginationMeta, RedeemStepResponse, RegisterRequest,
    RetryRenewalResponse, StarTransactionResponse, SubscriptionResponse, UserResponse,
};
use super::handlers;

#[derive(OpenApi)]
#[openapi(
    paths(
        handlers::register,
        handlers::login,
        handlers::get_user,
        handlers::list_users,
        handlers::create_subscription,
        handlers::get_subscription,
        handlers::list_subscriptions,
        handlers::retry_renewal_now,
        handlers::get_membership,
        handlers::list_star_transactions
    ),
    components(schemas(
        RegisterRequest,
        LoginRequest,
        LoginResponse,
        UserResponse,
        PaginatedUsersResponse,
        PaginationMeta,
        CreateSubscriptionRequest,
        SubscriptionResponse,
        PaginatedSubscriptionsResponse,
        RetryRenewalResponse,
        MembershipResponse,
        NextTierResponse,
        RedeemStepResponse,
        StarTransactionResponse,
        PaginatedStarTransactionsResponse,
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
