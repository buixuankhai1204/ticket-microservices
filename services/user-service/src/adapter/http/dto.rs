use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::domain::{
    Membership, NextTier, Pagination, RenewalAttempt, StarTransaction, Subscription, User,
    REDEEM_STEP_PERCENT, REDEEM_STEP_STARS,
};

#[derive(Debug, Deserialize, ToSchema)]
pub struct RegisterRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct LoginResponse {
    pub token: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct UserResponse {
    pub id: Uuid,
    pub email: String,
}

impl From<&User> for UserResponse {
    fn from(user: &User) -> Self {
        Self {
            id: user.id,
            email: user.email.clone(),
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct ErrorResponse {
    pub error: String,
}

#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateSubscriptionRequest {
    /// Code of a plan in the server-side catalog, e.g. `"basic"` or `"pro"`.
    pub plan_id: String,
    /// `"month"` or `"year"`.
    pub billing_interval: String,
    /// Opaque payment-provider token for one of the caller's saved payment methods.
    pub payment_method_id: String,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct SubscriptionResponse {
    pub id: Uuid,
    pub user_id: Uuid,
    pub plan_id: String,
    pub status: String,
    /// ISO-8601 date (`YYYY-MM-DD`) the next renewal falls due.
    pub current_period_end: String,
    pub billing_interval: String,
    pub price_minor: i64,
    pub currency: String,
}

impl From<&Subscription> for SubscriptionResponse {
    fn from(subscription: &Subscription) -> Self {
        Self {
            id: subscription.id,
            user_id: subscription.user_id,
            plan_id: subscription.plan_id.clone(),
            status: subscription.status.as_str().to_string(),
            current_period_end: subscription.current_period_end.to_string(),
            billing_interval: subscription.billing_interval.as_str().to_string(),
            price_minor: subscription.price_minor,
            currency: subscription.currency.clone(),
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct RetryRenewalResponse {
    pub subscription_id: Uuid,
    /// The billing period whose renewal was queued (`YYYY-MM-DD`).
    pub period_end: String,
    pub status: String,
    /// When Job B will next attempt the charge (RFC 3339). Set to ~now.
    pub next_attempt_at: String,
}

impl From<&RenewalAttempt> for RetryRenewalResponse {
    fn from(attempt: &RenewalAttempt) -> Self {
        Self {
            subscription_id: attempt.subscription_id,
            period_end: attempt.period_end.to_string(),
            status: attempt.status.as_str().to_string(),
            next_attempt_at: attempt.next_attempt_at.to_rfc3339(),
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
pub struct PaginatedUsersResponse {
    pub data: Vec<UserResponse>,
    pub pagination: PaginationMeta,
}

impl PaginatedUsersResponse {
    pub fn new(users: &[User], pagination: &Pagination, total: i64) -> Self {
        let data: Vec<UserResponse> = users.iter().map(UserResponse::from).collect();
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
pub struct PaginatedSubscriptionsResponse {
    pub data: Vec<SubscriptionResponse>,
    pub pagination: PaginationMeta,
}

impl PaginatedSubscriptionsResponse {
    pub fn new(subscriptions: &[Subscription], pagination: &Pagination, total: i64) -> Self {
        let data: Vec<SubscriptionResponse> = subscriptions
            .iter()
            .map(SubscriptionResponse::from)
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
pub struct NextTierResponse {
    pub tier: String,
    pub stars_needed: i64,
}

impl From<NextTier> for NextTierResponse {
    fn from(next: NextTier) -> Self {
        Self {
            tier: next.tier.as_str().to_string(),
            stars_needed: next.stars_needed,
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct RedeemStepResponse {
    pub stars: i64,
    pub percent: i64,
}

#[derive(Debug, Serialize, ToSchema)]
pub struct MembershipResponse {
    pub tier: String,
    pub balance: i64,
    pub qualifying_stars: i64,
    pub next_tier: Option<NextTierResponse>,
    pub max_discount_percent: i64,
    pub redeem_step: RedeemStepResponse,
}

impl From<&Membership> for MembershipResponse {
    fn from(membership: &Membership) -> Self {
        let tier = membership.tier();
        Self {
            tier: tier.as_str().to_string(),
            balance: membership.balance,
            qualifying_stars: membership.qualifying_stars,
            next_tier: membership.next_tier().map(NextTierResponse::from),
            max_discount_percent: tier.max_discount_percent(),
            redeem_step: RedeemStepResponse {
                stars: REDEEM_STEP_STARS,
                percent: REDEEM_STEP_PERCENT,
            },
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct StarTransactionResponse {
    pub id: Uuid,
    pub kind: String,
    pub stars: i64,
    pub booking_id: Uuid,
    pub event_id: Option<Uuid>,
    pub created_at: String,
}

impl From<&StarTransaction> for StarTransactionResponse {
    fn from(transaction: &StarTransaction) -> Self {
        Self {
            id: transaction.id,
            kind: transaction.kind.as_str().to_string(),
            stars: transaction.stars,
            booking_id: transaction.booking_id,
            event_id: transaction.ticketed_event_id,
            created_at: transaction.created_at.to_rfc3339(),
        }
    }
}

#[derive(Debug, Serialize, ToSchema)]
pub struct PaginatedStarTransactionsResponse {
    pub data: Vec<StarTransactionResponse>,
    pub pagination: PaginationMeta,
}

impl PaginatedStarTransactionsResponse {
    pub fn new(transactions: &[StarTransaction], pagination: &Pagination, total: i64) -> Self {
        let data: Vec<StarTransactionResponse> = transactions
            .iter()
            .map(StarTransactionResponse::from)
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
