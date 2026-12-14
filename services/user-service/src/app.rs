use std::collections::HashSet;
use std::sync::Arc;

use chrono::Duration;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::adapter::http::AppState;
use crate::adapter::messaging::kafka::{BookingStarsHandler, EventEventsHandler};
use crate::adapter::repository::email_notification_postgres::PostgresEmailNotificationRepository;
use crate::adapter::repository::membership_postgres::PostgresMembershipRepository;
use crate::adapter::repository::postgres::PostgresUserRepository;
use crate::adapter::repository::renewal_attempt_postgres::PostgresRenewalAttemptRepository;
use crate::adapter::repository::subscription_postgres::PostgresSubscriptionRepository;
use crate::adapter::security::{Argon2PasswordHasher, JwtKeys, JwtTokenIssuer};
use crate::domain::{
    ClaimedEmail, EmailGateway, Mailer, PasswordHasher, PaymentGateway, RenewalPolicy, TokenIssuer,
};
use crate::platform::db::DbPool;
use crate::platform::port::{
    EmailNotificationRepository, MembershipRepository, PgTransactor, RenewalAttemptRepository,
    SubscriptionRepository, Transactor, UserRepository,
};
use crate::usecase::{
    CreateSubscriptionUseCase, DispatchEmailsUseCase, EarnStarsUseCase, EmailDispatchSettings,
    EnqueueDueRenewalsUseCase, GetMembershipUseCase, GetSubscriptionUseCase, GetUserProfileUseCase,
    ListStarTransactionsUseCase, ListSubscriptionsUseCase, ListUsersUseCase, LoginUserUseCase,
    ProcessOutcome, ProcessRenewalAttemptUseCase, QueueRescheduleEmailsUseCase, RedeemStarsUseCase,
    RegisterUserUseCase, RetryRenewalNowUseCase, RevokeStarsUseCase, SendDunningEmailUseCase,
    WithdrawRedemptionUseCase, WithdrawRescheduleEmailsUseCase,
};

pub struct AppConfig {
    pub jwt_keys: JwtKeys,
    pub jwt_issuer: String,
    pub renewal_policy: RenewalPolicy,
    pub admin_user_ids: HashSet<Uuid>,
    pub email_dispatch: EmailDispatchSettings,
}

pub struct Gateways {
    pub payment: Arc<dyn PaymentGateway>,
    pub email: Arc<dyn EmailGateway>,
    pub mailer: Arc<dyn Mailer>,
}

pub struct App {
    pub state: Arc<AppState>,
    pub enqueue_due_renewals: Arc<EnqueueDueRenewalsUseCase>,
    pub process_renewal: Arc<ProcessRenewalAttemptUseCase>,
    pub send_dunning_email: Arc<SendDunningEmailUseCase>,
    pub earn_stars: Arc<EarnStarsUseCase>,
    pub revoke_stars: Arc<RevokeStarsUseCase>,
    pub redeem_stars: Arc<RedeemStarsUseCase>,
    pub withdraw_redemption: Arc<WithdrawRedemptionUseCase>,
    pub queue_reschedule_emails: Arc<QueueRescheduleEmailsUseCase>,
    pub withdraw_reschedule_emails: Arc<WithdrawRescheduleEmailsUseCase>,
    pub dispatch_emails: Arc<DispatchEmailsUseCase>,
}

pub async fn migrate(pool: &DbPool) -> Result<(), sqlx::migrate::MigrateError> {
    sqlx::migrate!("./migrations").run(pool).await
}

impl App {
    pub fn new(pool: DbPool, config: AppConfig, gateways: Gateways) -> Self {
        let user_repository: Arc<dyn UserRepository> = Arc::new(PostgresUserRepository::new());
        let subscription_repository: Arc<dyn SubscriptionRepository> =
            Arc::new(PostgresSubscriptionRepository::new());
        let renewal_attempt_repository: Arc<dyn RenewalAttemptRepository> =
            Arc::new(PostgresRenewalAttemptRepository::new());
        let membership_repository: Arc<dyn MembershipRepository> =
            Arc::new(PostgresMembershipRepository::new());
        let email_notification_repository: Arc<dyn EmailNotificationRepository> =
            Arc::new(PostgresEmailNotificationRepository::new());
        let password_hasher: Arc<dyn PasswordHasher> = Arc::new(Argon2PasswordHasher::new());
        let token_issuer: Arc<dyn TokenIssuer> = Arc::new(JwtTokenIssuer::new(
            config.jwt_keys.signing,
            Duration::hours(1),
            config.jwt_issuer.clone(),
        ));

        let jwt_decoding_key = config.jwt_keys.verification;
        let mut jwt_validation = jsonwebtoken::Validation::new(jsonwebtoken::Algorithm::RS256);
        jwt_validation.set_issuer(&[config.jwt_issuer.as_str()]);
        jwt_validation.validate_aud = false;

        let db: Arc<dyn Transactor> = Arc::new(PgTransactor::new(pool.clone()));

        let enqueue_due_renewals = Arc::new(EnqueueDueRenewalsUseCase::new(
            db.clone(),
            renewal_attempt_repository.clone(),
        ));
        let process_renewal = Arc::new(ProcessRenewalAttemptUseCase::new(
            db.clone(),
            renewal_attempt_repository.clone(),
            subscription_repository.clone(),
            gateways.payment.clone(),
            config.renewal_policy,
        ));
        let send_dunning_email = Arc::new(SendDunningEmailUseCase::new(
            db.clone(),
            renewal_attempt_repository.clone(),
            gateways.email,
        ));

        let earn_stars = Arc::new(EarnStarsUseCase::new(
            db.clone(),
            membership_repository.clone(),
            email_notification_repository.clone(),
        ));
        let revoke_stars = Arc::new(RevokeStarsUseCase::new(
            db.clone(),
            membership_repository.clone(),
            email_notification_repository.clone(),
        ));

        let redeem_stars = Arc::new(RedeemStarsUseCase::new(
            db.clone(),
            membership_repository.clone(),
        ));
        let withdraw_redemption = Arc::new(WithdrawRedemptionUseCase::new(
            db.clone(),
            membership_repository.clone(),
        ));

        let queue_reschedule_emails = Arc::new(QueueRescheduleEmailsUseCase::new(
            db.clone(),
            membership_repository.clone(),
            email_notification_repository.clone(),
        ));
        let withdraw_reschedule_emails = Arc::new(WithdrawRescheduleEmailsUseCase::new(
            db.clone(),
            membership_repository.clone(),
            email_notification_repository.clone(),
        ));

        let dispatch_emails = Arc::new(DispatchEmailsUseCase::new(
            db.clone(),
            email_notification_repository,
            gateways.mailer,
            config.email_dispatch,
        ));

        let state = Arc::new(AppState {
            register_user: RegisterUserUseCase::new(
                db.clone(),
                user_repository.clone(),
                password_hasher.clone(),
            ),
            login_user: LoginUserUseCase::new(
                db.clone(),
                user_repository.clone(),
                password_hasher,
                token_issuer,
            ),
            get_user_profile: GetUserProfileUseCase::new(db.clone(), user_repository.clone()),
            list_users: ListUsersUseCase::new(db.clone(), user_repository),
            create_subscription: CreateSubscriptionUseCase::new(
                db.clone(),
                subscription_repository.clone(),
                gateways.payment,
            ),
            get_subscription: GetSubscriptionUseCase::new(
                db.clone(),
                subscription_repository.clone(),
            ),
            list_subscriptions: ListSubscriptionsUseCase::new(
                db.clone(),
                subscription_repository.clone(),
            ),
            retry_renewal_now: RetryRenewalNowUseCase::new(
                db.clone(),
                subscription_repository,
                renewal_attempt_repository,
            ),
            get_membership: GetMembershipUseCase::new(db.clone(), membership_repository.clone()),
            list_star_transactions: ListStarTransactionsUseCase::new(db, membership_repository),
            db_pool: pool,
            jwt_decoding_key,
            jwt_validation,
            admin_user_ids: config.admin_user_ids,
        });

        Self {
            state,
            enqueue_due_renewals,
            process_renewal,
            send_dunning_email,
            earn_stars,
            revoke_stars,
            redeem_stars,
            withdraw_redemption,
            queue_reschedule_emails,
            withdraw_reschedule_emails,
            dispatch_emails,
        }
    }

    pub fn booking_stars_handler(&self) -> BookingStarsHandler {
        BookingStarsHandler::new(
            self.earn_stars.clone(),
            self.revoke_stars.clone(),
            self.redeem_stars.clone(),
            self.withdraw_redemption.clone(),
            "",
        )
    }

    pub fn event_events_handler(&self) -> EventEventsHandler {
        EventEventsHandler::new(
            self.queue_reschedule_emails.clone(),
            self.withdraw_reschedule_emails.clone(),
        )
    }
}

pub async fn run_renewal_batch(
    process: &ProcessRenewalAttemptUseCase,
    dunning: &SendDunningEmailUseCase,
    batch: usize,
    charging_timeout: Duration,
) {
    match process.reap_stale_charging(charging_timeout).await {
        Ok(0) => {}
        Ok(n) => tracing::warn!(reaped = n, "reset stale 'charging' renewal attempts"),
        Err(e) => tracing::error!(error = %e, "renewal charging reaper failed"),
    }

    for _ in 0..batch {
        match process.execute().await {
            Ok(ProcessOutcome::NothingDue) => break,
            Ok(ProcessOutcome::Skipped) => {
                tracing::debug!("renewal attempt skipped (row no longer charging)")
            }
            Ok(ProcessOutcome::Dunning { email }) => {
                let subscription_id = email.subscription_id;
                if let Err(e) = dunning.execute(email).await {
                    tracing::error!(error = %e, "dunning email use case failed");
                }
                tracing::info!(%subscription_id, "renewal dunning advanced");
            }
            Ok(ProcessOutcome::Renewed { subscription_id }) => {
                tracing::info!(%subscription_id, "subscription renewed")
            }
            Ok(ProcessOutcome::RetryScheduled { subscription_id }) => {
                tracing::info!(%subscription_id, "renewal retry scheduled")
            }
            Ok(ProcessOutcome::GaveUp { subscription_id }) => {
                tracing::warn!(%subscription_id, "renewal gave up — provider outage")
            }
            Ok(ProcessOutcome::EarlyRetryDeclined { subscription_id }) => {
                tracing::info!(%subscription_id, "manual renewal retry declined")
            }
            Ok(ProcessOutcome::Canceled { subscription_id }) => {
                tracing::warn!(%subscription_id, "subscription canceled — dunning exhausted")
            }
            Err(e) => {
                tracing::error!(error = %e, "renewal Job B iteration failed");
                break;
            }
        }
    }
}

pub async fn run_email_dispatch_pass(
    dispatch: &DispatchEmailsUseCase,
    shutdown: &CancellationToken,
) -> usize {
    let mut total = 0;
    while !shutdown.is_cancelled() {
        let claimed = match dispatch.claim().await {
            Ok(claimed) => claimed,
            Err(e) => {
                tracing::error!(error = %e, "email claim failed");
                break;
            }
        };
        total += deliver_claimed(dispatch, &claimed, shutdown).await;
        if claimed.len() < dispatch.batch_size() {
            break;
        }
    }
    total
}

async fn deliver_claimed(
    dispatch: &DispatchEmailsUseCase,
    claimed: &[ClaimedEmail],
    shutdown: &CancellationToken,
) -> usize {
    let mut handled = 0;
    for email in claimed {
        if shutdown.is_cancelled() {
            tracing::info!(
                left = claimed.len() - handled,
                "email dispatch stopped for shutdown, the rest are retried after their lease"
            );
            break;
        }
        if let Err(e) = dispatch.deliver(email).await {
            tracing::error!(
                email_id = %email.id,
                kind = email.kind.as_str(),
                attempt = email.attempts,
                error = %e,
                "email result write failed, the email is retried after its lease"
            );
        }
        handled += 1;
    }
    handled
}
