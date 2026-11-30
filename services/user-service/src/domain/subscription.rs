use chrono::{DateTime, Months, NaiveDate, Utc};
use uuid::Uuid;

use super::errors::UserError;

/// The renewal cadence of a subscription. Stored as the TEXT values the
/// `subscriptions.billing_interval` CHECK constraint allows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BillingInterval {
    Month,
    Year,
}

impl BillingInterval {
    pub fn as_str(&self) -> &'static str {
        match self {
            BillingInterval::Month => "month",
            BillingInterval::Year => "year",
        }
    }

    pub fn parse(value: &str) -> Result<Self, UserError> {
        match value.trim() {
            "month" => Ok(BillingInterval::Month),
            "year" => Ok(BillingInterval::Year),
            other => Err(UserError::InvalidSubscription(format!(
                "billing_interval must be 'month' or 'year', got '{other}'"
            ))),
        }
    }

    fn months(&self) -> u32 {
        match self {
            BillingInterval::Month => 1,
            BillingInterval::Year => 12,
        }
    }

    /// `from` advanced by one billing interval, or `None` on calendar overflow.
    pub fn advance(&self, from: NaiveDate) -> Option<NaiveDate> {
        from.checked_add_months(Months::new(self.months()))
    }
}

/// Lifecycle state of a subscription. Only `Active` is set here; `PastDue`,
/// `Canceled` and `Paused` are driven by the renewal Job B and the dunning
/// sequence (docs/sagas/renewal-subscriptions.md §2), wired separately.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SubscriptionStatus {
    Active,
    PastDue,
    Canceled,
    Paused,
}

impl SubscriptionStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            SubscriptionStatus::Active => "active",
            SubscriptionStatus::PastDue => "past_due",
            SubscriptionStatus::Canceled => "canceled",
            SubscriptionStatus::Paused => "paused",
        }
    }

    /// Parse a value read back from the `subscriptions.status` column. An
    /// unrecognised value means the DB drifted from this enum — a repository
    /// error, not a client error.
    pub fn parse(value: &str) -> Result<Self, UserError> {
        match value {
            "active" => Ok(SubscriptionStatus::Active),
            "past_due" => Ok(SubscriptionStatus::PastDue),
            "canceled" => Ok(SubscriptionStatus::Canceled),
            "paused" => Ok(SubscriptionStatus::Paused),
            other => Err(UserError::Repository(format!(
                "unknown subscription status in database: '{other}'"
            ))),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Plan {
    pub code: String,
    pub billing_interval: BillingInterval,
    pub price_minor: i64,
    pub currency: String,
}

impl Plan {
    pub fn normalize_code(value: &str) -> Result<String, UserError> {
        let value = value.trim();
        if value.is_empty() {
            return Err(UserError::InvalidSubscription(
                "plan_id must not be empty".to_string(),
            ));
        }
        Ok(value.to_string())
    }
}

#[derive(Debug, Clone)]
pub struct Subscription {
    pub id: Uuid,
    pub user_id: Uuid,
    pub plan_id: String,
    pub status: SubscriptionStatus,
    pub current_period_end: NaiveDate,
    pub billing_interval: BillingInterval,
    pub price_minor: i64,
    pub currency: String,
    pub payment_method_id: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl Subscription {
    pub fn new(user_id: Uuid, plan: &Plan, payment_method_id: String) -> Result<Self, UserError> {
        let payment_method_id = Self::normalize_payment_method_id(&payment_method_id)?;

        let now = Utc::now();
        let current_period_end =
            plan.billing_interval
                .advance(now.date_naive())
                .ok_or_else(|| {
                    UserError::InvalidSubscription("period end is out of range".to_string())
                })?;

        Ok(Self {
            id: Uuid::new_v4(),
            user_id,
            plan_id: plan.code.clone(),
            status: SubscriptionStatus::Active,
            current_period_end,
            billing_interval: plan.billing_interval,
            price_minor: plan.price_minor,
            currency: plan.currency.clone(),
            payment_method_id,
            created_at: now,
            updated_at: now,
        })
    }

    pub fn normalize_payment_method_id(value: &str) -> Result<String, UserError> {
        let value = value.trim();
        if value.is_empty() {
            return Err(UserError::InvalidSubscription(
                "payment_method_id must not be empty".to_string(),
            ));
        }
        Ok(value.to_string())
    }

    /// Whether a renewal for this subscription's current period can be retried.
    /// A `canceled` or `paused` subscription has no live billing period to
    /// charge, so a retry is a conflict with its state.
    pub fn ensure_renewal_retryable(&self, today: NaiveDate) -> Result<(), UserError> {
        match self.status {
            SubscriptionStatus::Active | SubscriptionStatus::PastDue
                if self.current_period_end > today =>
            {
                Err(UserError::RenewalNotRetryable(format!(
                    "the current period does not end until {}",
                    self.current_period_end
                )))
            }
            SubscriptionStatus::Active | SubscriptionStatus::PastDue => Ok(()),
            SubscriptionStatus::Canceled => Err(UserError::RenewalNotRetryable(
                "subscription is canceled".to_string(),
            )),
            SubscriptionStatus::Paused => Err(UserError::RenewalNotRetryable(
                "subscription is paused".to_string(),
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn date(y: i32, m: u32, d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, d).unwrap()
    }

    #[test]
    fn advance_clamps_to_month_end_and_rolls_over_the_year() {
        let month = BillingInterval::Month;
        assert_eq!(month.advance(date(2031, 1, 31)), Some(date(2031, 2, 28)));
        assert_eq!(month.advance(date(2032, 1, 31)), Some(date(2032, 2, 29)));
        assert_eq!(month.advance(date(2031, 12, 31)), Some(date(2032, 1, 31)));
        assert_eq!(
            BillingInterval::Year.advance(date(2032, 2, 29)),
            Some(date(2033, 2, 28))
        );
        assert_eq!(month.advance(NaiveDate::MAX), None);
    }

    fn plan() -> Plan {
        Plan {
            code: "pro".to_string(),
            billing_interval: BillingInterval::Year,
            price_minor: 19990,
            currency: "USD".to_string(),
        }
    }

    #[test]
    fn a_new_subscription_takes_its_price_and_period_from_the_plan() {
        let sub = Subscription::new(Uuid::new_v4(), &plan(), " pm_1 ".to_string()).unwrap();
        assert_eq!(
            (sub.plan_id.as_str(), sub.price_minor, sub.currency.as_str()),
            ("pro", 19990, "USD")
        );
        assert_eq!(sub.payment_method_id, "pm_1");
        assert_eq!(sub.status, SubscriptionStatus::Active);
        assert_eq!(
            sub.current_period_end,
            BillingInterval::Year
                .advance(sub.created_at.date_naive())
                .unwrap()
        );
        assert!(matches!(
            Subscription::new(Uuid::new_v4(), &plan(), "  ".to_string()),
            Err(UserError::InvalidSubscription(_))
        ));
    }

    #[test]
    fn a_retry_is_allowed_only_once_the_period_has_ended() {
        let today = date(2031, 3, 31);
        let mut sub = Subscription::new(Uuid::new_v4(), &plan(), "pm_1".to_string()).unwrap();
        for (period_end, allowed) in [
            (date(2031, 3, 30), true),
            (today, true),
            (date(2031, 4, 1), false),
        ] {
            sub.current_period_end = period_end;
            for status in [SubscriptionStatus::Active, SubscriptionStatus::PastDue] {
                sub.status = status;
                assert_eq!(
                    sub.ensure_renewal_retryable(today).is_ok(),
                    allowed,
                    "{period_end}"
                );
            }
        }
    }
}
