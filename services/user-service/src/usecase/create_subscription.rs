use std::sync::Arc;

use uuid::Uuid;

use crate::domain::{BillingInterval, PaymentGateway, Plan, Subscription, UserError};
use crate::platform::port::{SubscriptionRepository, Transactor};

pub struct CreateSubscriptionInput {
    pub user_id: Uuid,
    pub plan_id: String,
    pub billing_interval: String,
    pub payment_method_id: String,
}

pub struct CreateSubscriptionUseCase {
    db: Arc<dyn Transactor>,
    subscription_repository: Arc<dyn SubscriptionRepository>,
    payment_gateway: Arc<dyn PaymentGateway>,
}

impl CreateSubscriptionUseCase {
    pub fn new(
        db: Arc<dyn Transactor>,
        subscription_repository: Arc<dyn SubscriptionRepository>,
        payment_gateway: Arc<dyn PaymentGateway>,
    ) -> Self {
        Self {
            db,
            subscription_repository,
            payment_gateway,
        }
    }

    pub async fn execute(&self, input: CreateSubscriptionInput) -> Result<Subscription, UserError> {
        let billing_interval = BillingInterval::parse(&input.billing_interval)?;
        let plan_code = Plan::normalize_code(&input.plan_id)?;
        let payment_method_id =
            Subscription::normalize_payment_method_id(&input.payment_method_id)?;
        self.payment_gateway
            .verify_payment_method(input.user_id, &payment_method_id)
            .await?;

        let mut tx = self.db.begin().await?;
        let Some(plan) = self
            .subscription_repository
            .find_plan(&mut tx, &plan_code, billing_interval)
            .await?
        else {
            return Err(UserError::InvalidSubscription(format!(
                "there is no '{plan_code}' plan billed by the {}",
                billing_interval.as_str()
            )));
        };
        let subscription = Subscription::new(input.user_id, &plan, payment_method_id)?;
        self.subscription_repository
            .create(&mut tx, &subscription)
            .await?;
        tx.commit().await?;

        Ok(subscription)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::ports::MockPaymentGateway;
    use crate::domain::PaymentMethodError;
    use crate::platform::port::testing::{CallLog, Captured, FakeDb};
    use crate::platform::port::MockSubscriptionRepository;

    async fn create(
        ownership: Result<(), PaymentMethodError>,
        plan: Option<Plan>,
    ) -> (
        Result<Subscription, UserError>,
        CallLog,
        Captured<Subscription>,
    ) {
        let db = FakeDb::new();
        let log = db.log();
        let created = Captured::default();

        let mut gateway = MockPaymentGateway::new();
        let verify_log = log.clone();
        gateway
            .expect_verify_payment_method()
            .return_once(move |_, _| {
                verify_log.note("verify_payment_method");
                ownership
            });

        let mut subscriptions = MockSubscriptionRepository::new();
        let find_log = log.clone();
        subscriptions.expect_find_plan().returning(move |_, _, _| {
            find_log.note("find_plan");
            Ok(plan.clone())
        });
        let (create_log, capture) = (log.clone(), created.clone());
        subscriptions
            .expect_create()
            .returning(move |_, subscription| {
                create_log.note("create");
                capture.push(subscription.clone());
                Ok(())
            });

        let use_case = CreateSubscriptionUseCase::new(
            db.transactor(),
            Arc::new(subscriptions),
            Arc::new(gateway),
        );
        let result = use_case
            .execute(CreateSubscriptionInput {
                user_id: Uuid::new_v4(),
                plan_id: "pro".to_string(),
                billing_interval: "month".to_string(),
                payment_method_id: "pm_1".to_string(),
            })
            .await;
        (result, log, created)
    }

    fn pro() -> Plan {
        Plan {
            code: "pro".to_string(),
            billing_interval: BillingInterval::Month,
            price_minor: 1999,
            currency: "USD".to_string(),
        }
    }

    #[tokio::test]
    async fn the_payment_method_is_checked_before_the_transaction_and_the_plan_sets_the_price() {
        let (result, log, created) = create(Ok(()), Some(pro())).await;

        assert_eq!(result.unwrap().price_minor, 1999);
        assert_eq!(created.only().currency, "USD");
        assert_eq!(
            log.calls(),
            [
                "verify_payment_method",
                "begin",
                "find_plan",
                "create",
                "commit"
            ]
        );
    }

    #[tokio::test]
    async fn nothing_is_stored_for_a_foreign_method_a_silent_provider_or_an_unknown_plan() {
        let (foreign, log, _) = create(Err(PaymentMethodError::NotOwned), Some(pro())).await;
        assert!(matches!(foreign, Err(UserError::PaymentMethodRejected)));
        assert_eq!(log.calls(), ["verify_payment_method"]);

        let down = PaymentMethodError::Unavailable("timeout".to_string());
        let (unavailable, log, _) = create(Err(down), Some(pro())).await;
        assert!(matches!(
            unavailable,
            Err(UserError::PaymentProviderUnavailable(_))
        ));
        assert_eq!(log.calls(), ["verify_payment_method"]);

        let (unknown, log, created) = create(Ok(()), None).await;
        assert!(matches!(unknown, Err(UserError::InvalidSubscription(_))));
        assert!(created.all().is_empty());
        assert!(!log.committed());
    }
}
