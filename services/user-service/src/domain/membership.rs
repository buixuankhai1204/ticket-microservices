use uuid::Uuid;

pub const STARS_PER_EVENT: i64 = 10;
pub const REDEEM_STEP_STARS: i64 = 10;
pub const REDEEM_STEP_PERCENT: i64 = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tier {
    Bronze,
    Silver,
    Gold,
    Platinum,
}

impl Tier {
    pub fn for_stars(qualifying_stars: i64) -> Self {
        [Tier::Platinum, Tier::Gold, Tier::Silver]
            .into_iter()
            .find(|tier| qualifying_stars >= tier.threshold())
            .unwrap_or(Tier::Bronze)
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Tier::Bronze => "bronze",
            Tier::Silver => "silver",
            Tier::Gold => "gold",
            Tier::Platinum => "platinum",
        }
    }

    pub fn threshold(&self) -> i64 {
        match self {
            Tier::Bronze => 0,
            Tier::Silver => 50,
            Tier::Gold => 150,
            Tier::Platinum => 300,
        }
    }

    pub fn next(&self) -> Option<Self> {
        match self {
            Tier::Bronze => Some(Tier::Silver),
            Tier::Silver => Some(Tier::Gold),
            Tier::Gold => Some(Tier::Platinum),
            Tier::Platinum => None,
        }
    }

    pub fn max_discount_percent(&self) -> i64 {
        match self {
            Tier::Bronze => 10,
            Tier::Silver => 15,
            Tier::Gold => 20,
            Tier::Platinum => 25,
        }
    }

    pub fn max_redeemable_stars(&self) -> i64 {
        self.max_discount_percent() / REDEEM_STEP_PERCENT * REDEEM_STEP_STARS
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NextTier {
    pub tier: Tier,
    pub stars_needed: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RedemptionRejection {
    InvalidAmount,
    TierLimit,
    InsufficientStars,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Membership {
    pub user_id: Uuid,
    pub balance: i64,
    pub qualifying_stars: i64,
}

impl Membership {
    pub fn new(user_id: Uuid) -> Self {
        Self {
            user_id,
            balance: 0,
            qualifying_stars: 0,
        }
    }

    pub fn tier(&self) -> Tier {
        Tier::for_stars(self.qualifying_stars)
    }

    pub fn next_tier(&self) -> Option<NextTier> {
        self.tier().next().map(|tier| NextTier {
            tier,
            stars_needed: tier.threshold() - self.qualifying_stars,
        })
    }

    pub fn earn(&mut self) {
        self.balance += STARS_PER_EVENT;
        self.qualifying_stars += STARS_PER_EVENT;
    }

    pub fn revoke(&mut self) {
        self.balance -= STARS_PER_EVENT;
        self.qualifying_stars = (self.qualifying_stars - STARS_PER_EVENT).max(0);
    }

    pub fn redeem(&mut self, stars: i64) -> Result<i64, RedemptionRejection> {
        if stars <= 0 || stars % REDEEM_STEP_STARS != 0 {
            return Err(RedemptionRejection::InvalidAmount);
        }
        if stars > self.tier().max_redeemable_stars() {
            return Err(RedemptionRejection::TierLimit);
        }
        if stars > self.balance {
            return Err(RedemptionRejection::InsufficientStars);
        }
        self.balance -= stars;
        Ok(stars / REDEEM_STEP_STARS * REDEEM_STEP_PERCENT)
    }

    pub fn refund(&mut self, stars: i64) {
        self.balance = self.balance.saturating_add(stars);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn member(balance: i64, qualifying_stars: i64) -> Membership {
        Membership {
            balance,
            qualifying_stars,
            ..Membership::new(Uuid::new_v4())
        }
    }

    #[test]
    fn the_tier_changes_exactly_at_each_threshold() {
        for (qualifying, tier, max_percent, max_stars, next) in [
            (0, Tier::Bronze, 10, 20, Some((Tier::Silver, 50))),
            (49, Tier::Bronze, 10, 20, Some((Tier::Silver, 1))),
            (50, Tier::Silver, 15, 30, Some((Tier::Gold, 100))),
            (149, Tier::Silver, 15, 30, Some((Tier::Gold, 1))),
            (150, Tier::Gold, 20, 40, Some((Tier::Platinum, 150))),
            (299, Tier::Gold, 20, 40, Some((Tier::Platinum, 1))),
            (300, Tier::Platinum, 25, 50, None),
        ] {
            let membership = member(0, qualifying);
            assert_eq!(membership.tier(), tier, "{qualifying}");
            assert_eq!(tier.max_discount_percent(), max_percent, "{qualifying}");
            assert_eq!(tier.max_redeemable_stars(), max_stars, "{qualifying}");
            assert_eq!(
                membership
                    .next_tier()
                    .map(|next| (next.tier, next.stars_needed)),
                next,
                "{qualifying}"
            );
        }
    }

    #[test]
    fn spending_keeps_the_tier_and_revoking_spent_stars_leaves_a_debt() {
        let mut membership = member(40, 40);

        membership.earn();
        assert_eq!((membership.balance, membership.qualifying_stars), (50, 50));
        assert_eq!(membership.tier(), Tier::Silver);

        membership.redeem(30).unwrap();
        membership.redeem(20).unwrap();
        assert_eq!((membership.balance, membership.qualifying_stars), (0, 50));
        assert_eq!(membership.tier(), Tier::Silver);

        membership.revoke();
        assert_eq!((membership.balance, membership.qualifying_stars), (-10, 40));
        assert_eq!(membership.tier(), Tier::Bronze);
        assert_eq!(
            membership.redeem(10),
            Err(RedemptionRejection::InsufficientStars)
        );

        membership.refund(20);
        assert_eq!((membership.balance, membership.qualifying_stars), (10, 40));

        let mut full = member(i64::MAX - 5, 0);
        full.refund(20);
        assert_eq!(full.balance, i64::MAX);
    }

    #[test]
    fn qualifying_stars_never_go_below_zero() {
        let mut membership = member(0, 0);
        membership.revoke();
        assert_eq!((membership.balance, membership.qualifying_stars), (-10, 0));
    }

    #[test]
    fn a_redemption_is_limited_by_its_step_the_tier_and_the_balance() {
        use RedemptionRejection::{InsufficientStars, InvalidAmount, TierLimit};

        for (balance, qualifying, stars, expected) in [
            (100, 0, 10, Ok(5)),
            (100, 0, 20, Ok(10)),
            (20, 0, 20, Ok(10)),
            (100, 300, 50, Ok(25)),
            (100, 0, 0, Err(InvalidAmount)),
            (100, 0, -10, Err(InvalidAmount)),
            (100, 0, 15, Err(InvalidAmount)),
            (100, 0, 30, Err(TierLimit)),
            (100, 50, 40, Err(TierLimit)),
            (100, 150, 50, Err(TierLimit)),
            (100, 300, 60, Err(TierLimit)),
            (10, 0, 30, Err(TierLimit)),
            (10, 0, 20, Err(InsufficientStars)),
        ] {
            let mut membership = member(balance, qualifying);
            assert_eq!(
                membership.redeem(stars),
                expected,
                "{stars} of {balance} at {qualifying}"
            );
            let spent = if expected.is_ok() { stars } else { 0 };
            assert_eq!(membership.balance, balance - spent);
            assert_eq!(membership.qualifying_stars, qualifying);
        }
    }
}
