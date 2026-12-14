use std::collections::HashSet;
use std::env;
use std::sync::Arc;

use ::metrics::gauge;
use axum::middleware::from_fn;
use axum::routing::get;
use chrono::Duration;
use tokio_util::sync::CancellationToken;
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;
use uuid::Uuid;

use user_service::adapter::email::{
    HttpEmailGateway, LogMailer, SmtpMailer, SmtpSettings, StubEmailGateway,
};
use user_service::adapter::http::{build_router, metrics, request_log, ApiDoc};
use user_service::adapter::messaging::kafka::SagaConsumer;
use user_service::adapter::payment::{HttpPaymentGateway, StubOutcome, StubPaymentGateway};
use user_service::adapter::security::JwtKeys;
use user_service::app::{
    self, run_email_dispatch_pass, run_renewal_batch, App, AppConfig, Gateways,
};
use user_service::domain::{EmailGateway, Mailer, PaymentGateway, RenewalPolicy};
use user_service::platform::{self, db};
use user_service::usecase::{
    DispatchEmailsUseCase, EmailDispatchSettings, EnqueueDueRenewalsUseCase, EnqueueOutcome,
    ProcessRenewalAttemptUseCase, SendDunningEmailUseCase,
};

fn key_file_from_env(var: &str) -> Vec<u8> {
    let path = env::var(var).unwrap_or_else(|_| panic!("{var} must be set"));
    std::fs::read(&path).unwrap_or_else(|e| panic!("{var}: cannot read {path}: {e}"))
}

fn jwt_keys_from_env() -> JwtKeys {
    let private = key_file_from_env("JWT_PRIVATE_KEY_FILE");
    let public = key_file_from_env("JWT_PUBLIC_KEY_FILE");
    JwtKeys::from_pem(&private, &public).unwrap_or_else(|e| {
        panic!("JWT_PRIVATE_KEY_FILE and JWT_PUBLIC_KEY_FILE must hold a PEM RSA key pair: {e}")
    })
}

fn env_parse<T: std::str::FromStr>(key: &str, default: T) -> T {
    env::var(key)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

fn admin_user_ids_from_env(key: &str) -> HashSet<Uuid> {
    env::var(key)
        .unwrap_or_default()
        .split(',')
        .map(str::trim)
        .filter(|raw| !raw.is_empty())
        .map(|raw| {
            Uuid::parse_str(raw)
                .unwrap_or_else(|_| panic!("{key} contains {raw:?}, which is not a user id"))
        })
        .collect()
}

fn provider_base_url(key: &str) -> Option<String> {
    env::var(key).ok().filter(|v| !v.trim().is_empty())
}

struct ChosenMailer {
    mailer: Arc<dyn Mailer>,
    send_timeout: Option<Duration>,
}

fn mailer_from_env() -> ChosenMailer {
    let settings = SmtpSettings::from_lookup(
        |key| env::var(key).ok(),
        |path| {
            std::fs::read_to_string(path)
                .map_err(|e| format!("SMTP_PASSWORD_FILE: cannot read {path}: {e}"))
        },
    )
    .unwrap_or_else(|reason| panic!("{reason}"));
    match &settings {
        Some(settings) => tracing::info!(
            host = %settings.host,
            port = settings.port,
            "emails are sent over SMTP"
        ),
        None => tracing::warn!("SMTP_HOST is not set, emails are logged and skipped"),
    }
    choose_mailer(settings).unwrap_or_else(|reason| panic!("{reason}"))
}

fn choose_mailer(settings: Option<SmtpSettings>) -> Result<ChosenMailer, String> {
    let Some(settings) = settings else {
        return Ok(ChosenMailer {
            mailer: Arc::new(LogMailer),
            send_timeout: None,
        });
    };
    let timeout = settings.timeout;
    let send_timeout =
        Duration::from_std(timeout).map_err(|_| "SMTP_TIMEOUT_SECS is too large".to_string())?;
    Ok(ChosenMailer {
        mailer: Arc::new(SmtpMailer::new(settings)?),
        send_timeout: Some(send_timeout),
    })
}

fn email_dispatch_settings_from_env() -> EmailDispatchSettings {
    let d = EmailDispatchSettings::default();
    let settings = EmailDispatchSettings {
        batch: env_parse("EMAIL_DISPATCH_BATCH", d.batch),
        lease: Duration::seconds(env_parse("EMAIL_CLAIM_LEASE_SECS", d.lease.num_seconds())),
    };
    assert!(
        settings.batch >= 1,
        "EMAIL_DISPATCH_BATCH must be at least 1"
    );
    assert!(
        settings.lease > Duration::zero(),
        "EMAIL_CLAIM_LEASE_SECS must be positive"
    );
    settings
}

fn spawn_email_dispatcher(
    dispatch: Arc<DispatchEmailsUseCase>,
    interval: std::time::Duration,
    shutdown: CancellationToken,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(interval);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            tokio::select! {
                _ = shutdown.cancelled() => return,
                _ = ticker.tick() => {
                    run_email_dispatch_pass(&dispatch, &shutdown).await;
                }
            }
        }
    })
}

fn spawn_email_queue_reporter(
    dispatch: Arc<DispatchEmailsUseCase>,
    interval: std::time::Duration,
    shutdown: CancellationToken,
) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(interval);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            tokio::select! {
                _ = shutdown.cancelled() => return,
                _ = ticker.tick() => match dispatch.health().await {
                    Ok(health) => {
                        gauge!("email_notifications_overdue").set(health.overdue as f64);
                        gauge!("email_notifications_failed").set(health.failed as f64);
                    }
                    Err(e) => tracing::error!(error = %e, "email queue health check failed"),
                },
            }
        }
    })
}

fn renewal_policy_from_env() -> RenewalPolicy {
    let d = RenewalPolicy::default();
    RenewalPolicy {
        max_transient_attempts: env_parse(
            "RENEWAL_MAX_TRANSIENT_ATTEMPTS",
            d.max_transient_attempts,
        ),
        backoff_base: Duration::seconds(env_parse(
            "RENEWAL_BACKOFF_BASE_SECS",
            d.backoff_base.num_seconds(),
        )),
        backoff_cap: Duration::seconds(env_parse(
            "RENEWAL_BACKOFF_CAP_SECS",
            d.backoff_cap.num_seconds(),
        )),
        dunning_schedule_days: env::var("RENEWAL_DUNNING_SCHEDULE_DAYS")
            .ok()
            .map(|s| {
                s.split(',')
                    .filter_map(|x| x.trim().parse::<i64>().ok())
                    .collect::<Vec<_>>()
            })
            .filter(|v| !v.is_empty())
            .unwrap_or(d.dunning_schedule_days),
    }
}

fn spawn_renewal_job_a(enqueue: Arc<EnqueueDueRenewalsUseCase>) {
    let interval_secs: u64 = env_parse("RENEWAL_ENQUEUE_INTERVAL_SECS", 86400);

    tokio::spawn(async move {
        let mut ticker =
            tokio::time::interval(std::time::Duration::from_secs(interval_secs.max(1)));
        loop {
            ticker.tick().await;

            match enqueue.execute().await {
                Ok(EnqueueOutcome::LockNotHeld) => {}
                Ok(EnqueueOutcome::Enqueued(0)) => {}
                Ok(EnqueueOutcome::Enqueued(n)) => {
                    tracing::info!(enqueued = n, "renewal Job A enqueued due renewals")
                }
                Err(e) => tracing::error!(error = %e, "renewal Job A iteration failed"),
            }
        }
    });
}

/// Renewal Job B (docs/sagas/renewal-subscriptions.md §2): an in-process ticker
/// that, each tick, reaps stale `charging` rows then drains up to
/// `RENEWAL_BATCH_SIZE` due attempts. No advisory lock — `FOR UPDATE SKIP
/// LOCKED` in the claim makes concurrent replicas safe. Not part of graceful
/// shutdown (matches the seat-reservation reaper pattern).
fn spawn_renewal_job_b(
    process: Arc<ProcessRenewalAttemptUseCase>,
    dunning: Arc<SendDunningEmailUseCase>,
) {
    let interval_secs: u64 = env_parse("RENEWAL_PROCESS_INTERVAL_SECS", 600);
    let batch: usize = env_parse("RENEWAL_BATCH_SIZE", 100);
    let charging_timeout_secs: i64 = env_parse("RENEWAL_CHARGING_TIMEOUT_SECS", 900);

    tokio::spawn(async move {
        let mut ticker =
            tokio::time::interval(std::time::Duration::from_secs(interval_secs.max(1)));
        loop {
            ticker.tick().await;
            run_renewal_batch(
                &process,
                &dunning,
                batch,
                Duration::seconds(charging_timeout_secs),
            )
            .await;
        }
    });
}

#[tokio::main]
async fn main() {
    platform::logging::init();

    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let kafka_brokers = env::var("KAFKA_BROKERS").expect("KAFKA_BROKERS must be set");
    let booking_events_topic =
        env::var("KAFKA_BOOKING_EVENTS_TOPIC").unwrap_or_else(|_| "booking.events".to_string());
    let event_events_topic =
        env::var("KAFKA_EVENT_EVENTS_TOPIC").unwrap_or_else(|_| "event.events".to_string());
    let consumer_max_attempts: u32 = env_parse("KAFKA_CONSUMER_MAX_ATTEMPTS", 20);
    let max_connections: u32 = env_parse("DB_MAX_CONNECTIONS", 10);

    let pool = db::build_pool(&database_url, max_connections)
        .await
        .expect("failed to connect to postgres");

    app::migrate(&pool)
        .await
        .expect("failed to run database migrations");

    let payment_gateway: Arc<dyn PaymentGateway> = match provider_base_url(
        "PAYMENT_PROVIDER_BASE_URL",
    ) {
        Some(base_url) => {
            let timeout_secs: u64 = env_parse("PAYMENT_TIMEOUT_SECS", 30);
            let charging_timeout_secs: u64 = env_parse("RENEWAL_CHARGING_TIMEOUT_SECS", 900);
            assert!(
                timeout_secs < charging_timeout_secs,
                "PAYMENT_TIMEOUT_SECS must be shorter than RENEWAL_CHARGING_TIMEOUT_SECS, otherwise the reaper can reset a row whose charge is still in flight"
            );
            let api_key = env::var("PAYMENT_PROVIDER_API_KEY").expect(
                "PAYMENT_PROVIDER_API_KEY must be set when PAYMENT_PROVIDER_BASE_URL is set",
            );
            Arc::new(
                HttpPaymentGateway::new(
                    &base_url,
                    api_key,
                    std::time::Duration::from_secs(timeout_secs),
                )
                .expect("failed to build the payment provider client"),
            )
        }
        None => Arc::new(StubPaymentGateway::new(StubOutcome::from_env(
            "PAYMENT_STUB_OUTCOME",
        ))),
    };
    let email_gateway: Arc<dyn EmailGateway> = match provider_base_url("EMAIL_PROVIDER_BASE_URL") {
        Some(base_url) => {
            let timeout_secs: u64 = env_parse("EMAIL_TIMEOUT_SECS", 10);
            let api_key = env::var("EMAIL_PROVIDER_API_KEY")
                .expect("EMAIL_PROVIDER_API_KEY must be set when EMAIL_PROVIDER_BASE_URL is set");
            Arc::new(
                HttpEmailGateway::new(
                    &base_url,
                    api_key,
                    std::time::Duration::from_secs(timeout_secs),
                )
                .expect("failed to build the email provider client"),
            )
        }
        None => Arc::new(StubEmailGateway::from_env("EMAIL_STUB_FAIL")),
    };

    let chosen_mailer = mailer_from_env();
    let email_dispatch = email_dispatch_settings_from_env();
    if let Some(send_timeout) = chosen_mailer.send_timeout {
        assert!(
            email_dispatch.lease_outlasts_batch(send_timeout),
            "EMAIL_CLAIM_LEASE_SECS must be above EMAIL_DISPATCH_BATCH x (SMTP_TIMEOUT_SECS + 5), otherwise a claim can expire while its batch is still sending"
        );
    }
    let email_dispatch_interval =
        std::time::Duration::from_secs(env_parse("EMAIL_DISPATCH_INTERVAL", 30u64).max(1));

    let renewal_policy = renewal_policy_from_env();
    assert!(
        renewal_policy.has_valid_dunning_schedule(),
        "RENEWAL_DUNNING_SCHEDULE_DAYS must be positive days in strictly increasing order"
    );

    let admin_user_ids = admin_user_ids_from_env("USER_ADMIN_USER_IDS");
    if admin_user_ids.is_empty() {
        tracing::warn!("USER_ADMIN_USER_IDS is empty, nobody can list users");
    }

    let application = App::new(
        pool.clone(),
        AppConfig {
            jwt_keys: jwt_keys_from_env(),
            jwt_issuer: env::var("JWT_ISSUER").unwrap_or_else(|_| "user-service".to_string()),
            renewal_policy,
            admin_user_ids,
            email_dispatch,
        },
        Gateways {
            payment: payment_gateway,
            email: email_gateway,
            mailer: chosen_mailer.mailer,
        },
    );

    spawn_renewal_job_a(application.enqueue_due_renewals.clone());
    spawn_renewal_job_b(
        application.process_renewal.clone(),
        application.send_dunning_email.clone(),
    );

    let shutdown = CancellationToken::new();
    let booking_consumer = SagaConsumer::new(
        &kafka_brokers,
        &booking_events_topic,
        consumer_max_attempts,
        application.booking_stars_handler(),
    )
    .expect("failed to create the booking.events consumer");
    let booking_consumer_task = tokio::spawn(booking_consumer.run(shutdown.clone()));
    let event_consumer = SagaConsumer::new(
        &kafka_brokers,
        &event_events_topic,
        consumer_max_attempts,
        application.event_events_handler(),
    )
    .expect("failed to create the event.events consumer");
    let event_consumer_task = tokio::spawn(event_consumer.run(shutdown.clone()));
    let email_dispatcher_task = spawn_email_dispatcher(
        application.dispatch_emails.clone(),
        email_dispatch_interval,
        shutdown.clone(),
    );
    let email_reporter_task = spawn_email_queue_reporter(
        application.dispatch_emails.clone(),
        email_dispatch_interval,
        shutdown.clone(),
    );

    let metrics_pool = pool.clone();
    let state = application.state.clone();

    let metrics_handle = metrics::install_recorder();

    let app = build_router(state)
        .route(
            "/metrics",
            get(move || {
                let pool = metrics_pool.clone();
                let handle = metrics_handle.clone();
                async move {
                    metrics::record_pool_stats(&pool);
                    handle.render()
                }
            }),
        )
        .layer(from_fn(metrics::track_metrics))
        .layer(from_fn(request_log::log_requests))
        .merge(SwaggerUi::new("/swagger-ui").url("/api-docs/openapi.json", ApiDoc::openapi()));

    let port: u16 = env_parse("PORT", 8081);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port))
        .await
        .expect("failed to bind listener");

    tracing::info!(port, "user-service listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal(shutdown.clone()))
        .await
        .expect("server error");

    shutdown.cancel();
    if let Err(e) = booking_consumer_task.await {
        tracing::error!(error = %e, "booking.events consumer task failed");
    }
    if let Err(e) = event_consumer_task.await {
        tracing::error!(error = %e, "event.events consumer task failed");
    }
    if let Err(e) = email_dispatcher_task.await {
        tracing::error!(error = %e, "email dispatcher task failed");
    }
    if let Err(e) = email_reporter_task.await {
        tracing::error!(error = %e, "email queue reporter task failed");
    }
}

async fn shutdown_signal(shutdown: CancellationToken) {
    let ctrl_c = async {
        tokio::signal::ctrl_c()
            .await
            .expect("failed to install ctrl_c handler");
    };

    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }

    shutdown.cancel();
    tracing::info!("shutdown signal received, draining in-flight requests");
}

#[cfg(test)]
mod tests {
    use super::*;
    use user_service::adapter::email::SmtpTls;

    #[test]
    fn only_the_smtp_mailer_carries_a_send_timeout_for_the_lease_check() {
        assert_eq!(choose_mailer(None).unwrap().send_timeout, None);

        let smtp = choose_mailer(Some(SmtpSettings {
            host: "smtp.example.com".to_string(),
            port: 587,
            tls: SmtpTls::StartTls,
            credentials: None,
            from: "tickets@example.com".to_string(),
            timeout: std::time::Duration::from_secs(10),
        }))
        .unwrap();
        assert_eq!(smtp.send_timeout, Some(Duration::seconds(10)));
        assert!(!EmailDispatchSettings {
            batch: 20,
            lease: Duration::seconds(300),
        }
        .lease_outlasts_batch(smtp.send_timeout.unwrap()));
    }
}
