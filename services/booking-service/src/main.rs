use std::collections::HashSet;
use std::env;
use std::time::Duration;

use axum::middleware::from_fn;
use axum::routing::get;
use jsonwebtoken::DecodingKey;
use tokio_util::sync::CancellationToken;
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;
use uuid::Uuid;

use booking_service::adapter::health_reporter::run_booking_health_reporter;
use booking_service::adapter::http::{build_router, metrics, request_log, ApiDoc};
use booking_service::app::{self, App, AppConfig};
use booking_service::platform::{self, db};

fn public_key_from_env(var: &str) -> DecodingKey {
    let path = env::var(var).unwrap_or_else(|_| panic!("{var} must be set"));
    let pem = std::fs::read(&path).unwrap_or_else(|e| panic!("{var}: cannot read {path}: {e}"));
    DecodingKey::from_rsa_pem(&pem)
        .unwrap_or_else(|e| panic!("{var}: {path} is not a PEM RSA public key: {e}"))
}

fn env_parse<T: std::str::FromStr>(key: &str, default: T) -> T {
    env::var(key)
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(default)
}

fn flag_from_env(key: &str) -> bool {
    match env::var(key) {
        Err(_) => false,
        Ok(raw) => match raw.trim().to_ascii_lowercase().as_str() {
            "" | "false" | "0" => false,
            "true" | "1" => true,
            other => {
                eprintln!("{key} must be true, false, 1 or 0, got {other:?}");
                std::process::exit(1);
            }
        },
    }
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

#[tokio::main]
async fn main() {
    platform::logging::init();

    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");
    let pool = db::build_pool(&database_url, env_parse("DB_MAX_CONNECTIONS", 10))
        .await
        .expect("failed to connect to postgres");

    app::migrate(&pool)
        .await
        .expect("failed to run database migrations");

    let admin_user_ids = admin_user_ids_from_env("BOOKING_ADMIN_USER_IDS");
    if admin_user_ids.is_empty() {
        tracing::warn!("BOOKING_ADMIN_USER_IDS is empty, nobody can use the admin booking routes");
    }

    let payments_enabled = flag_from_env("PAYMENTS_ENABLED");
    tracing::info!(payments_enabled, "payments flag");

    let config = AppConfig {
        jwt_public_key: public_key_from_env("JWT_PUBLIC_KEY_FILE"),
        jwt_issuer: env::var("JWT_ISSUER").unwrap_or_else(|_| "user-service".to_string()),
        kafka_brokers: env::var("KAFKA_BROKERS").expect("KAFKA_BROKERS must be set"),
        seat_reservation_topic: env::var("KAFKA_SEAT_RESERVATION_EVENTS_TOPIC")
            .unwrap_or_else(|_| "seat_reservation.events".to_string()),
        membership_events_topic: env::var("KAFKA_MEMBERSHIP_EVENTS_TOPIC")
            .unwrap_or_else(|_| "membership.events".to_string()),
        event_events_topic: env::var("KAFKA_EVENT_EVENTS_TOPIC")
            .unwrap_or_else(|_| "event.events".to_string()),
        payment_events_topic: env::var("KAFKA_PAYMENT_EVENTS_TOPIC")
            .unwrap_or_else(|_| "payment.events".to_string()),
        consumer_group_suffix: env::var("KAFKA_GROUP_SUFFIX").unwrap_or_default(),
        consumer_max_attempts: env_parse("KAFKA_CONSUMER_MAX_ATTEMPTS", 20),
        pending_timeout_secs: env_parse("BOOKING_PENDING_TIMEOUT", 120),
        reaper_interval_secs: env_parse("BOOKING_REAPER_INTERVAL", 30),
        hold_timeout_secs: env_parse("BOOKING_HOLD_TIMEOUT", 600),
        admin_user_ids,
        payments_enabled,
        payment_currency: env::var("PAYMENT_CURRENCY").unwrap_or_else(|_| "VND".to_string()),
    };
    let reaper_interval_secs = config.reaper_interval_secs;
    let health_interval_secs: u64 = env_parse("BOOKING_HEALTH_INTERVAL", 60);

    let metrics_pool = pool.clone();
    let application = App::new(pool, config);

    let hold_consumer = application
        .hold_consumer()
        .expect("failed to create SeatReserved consumer");
    let cancel_consumer = application
        .cancel_consumer()
        .expect("failed to create SeatReservationFailed consumer");
    let apply_discount_consumer = application
        .apply_discount_consumer()
        .expect("failed to create StarsRedeemed consumer");
    let reject_discount_consumer = application
        .reject_discount_consumer()
        .expect("failed to create StarRedemptionRejected consumer");
    let event_cancelled_consumer = application
        .event_cancelled_consumer()
        .expect("failed to create EventCancelled consumer");
    let payment_succeeded_consumer = application
        .payment_succeeded_consumer()
        .expect("failed to create PaymentSucceeded consumer");
    let App {
        state,
        reaper,
        health_reporter,
        ..
    } = application;

    let metrics_handle = metrics::install_recorder();

    let shutdown = CancellationToken::new();
    let background_tasks = vec![
        tokio::spawn(hold_consumer.run(shutdown.clone())),
        tokio::spawn(cancel_consumer.run(shutdown.clone())),
        tokio::spawn(apply_discount_consumer.run(shutdown.clone())),
        tokio::spawn(reject_discount_consumer.run(shutdown.clone())),
        tokio::spawn(event_cancelled_consumer.run(shutdown.clone())),
        tokio::spawn(payment_succeeded_consumer.run(shutdown.clone())),
        tokio::spawn(reaper.run(shutdown.clone(), Duration::from_secs(reaper_interval_secs))),
        tokio::spawn(run_booking_health_reporter(
            health_reporter,
            shutdown.clone(),
            Duration::from_secs(health_interval_secs),
        )),
    ];

    let router = build_router(state)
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

    let port: u16 = env_parse("PORT", 8083);
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port))
        .await
        .expect("failed to bind listener");

    tracing::info!(port, "booking-service listening");

    let server_shutdown = shutdown.clone();
    axum::serve(listener, router)
        .with_graceful_shutdown(async move {
            shutdown_signal().await;
            server_shutdown.cancel();
        })
        .await
        .expect("server error");

    for task in background_tasks {
        let _ = task.await;
    }
}

async fn shutdown_signal() {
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

    tracing::info!("shutdown signal received, draining in-flight requests");
}
