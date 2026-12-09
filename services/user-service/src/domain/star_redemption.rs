use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::membership::RedemptionRejection;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StarRedemptionStatus {
    Redeemed,
    Rejected,
    Released,
}

impl StarRedemptionStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            StarRedemptionStatus::Redeemed => "redeemed",
            StarRedemptionStatus::Rejected => "rejected",
            StarRedemptionStatus::Released => "released",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [
            StarRedemptionStatus::Redeemed,
            StarRedemptionStatus::Rejected,
            StarRedemptionStatus::Released,
        ]
        .into_iter()
        .find(|status| status.as_str() == value)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StarRedemption {
    pub request_id: Uuid,
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub stars: Option<i64>,
    pub status: StarRedemptionStatus,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RejectionReason {
    InvalidAmount,
    TierLimit,
    InsufficientStars,
    BookingClosed,
    AlreadyRedeemed,
}

impl From<RedemptionRejection> for RejectionReason {
    fn from(rejection: RedemptionRejection) -> Self {
        match rejection {
            RedemptionRejection::InvalidAmount => RejectionReason::InvalidAmount,
            RedemptionRejection::TierLimit => RejectionReason::TierLimit,
            RedemptionRejection::InsufficientStars => RejectionReason::InsufficientStars,
        }
    }
}
