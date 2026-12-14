mod common;

use std::collections::{HashSet, VecDeque};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;

use chrono::{Months, NaiveDate, Utc};
use common::{
    booking_event_payload, jwt_keys, new_database, published_events, published_of, Account, Api,
    Charge, ScriptedEmail, ScriptedPayment, TestDb, TestKeys, PASSWORD,
};
use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
use serde::Serialize;
use serde_json::{json, Value};
use sqlx::PgPool;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use user_service::adapter::email::LogMailer;
use user_service::adapter::http::build_router;
use user_service::adapter::messaging::kafka::{HandlerError, Parsed, SagaHandler};
use user_service::adapter::security::JwtKeys;
use user_service::app::{run_email_dispatch_pass, run_renewal_batch, App, AppConfig, Gateways};
use user_service::domain::{
    ClaimedEmail, Delivery, MailError, Mailer, OutgoingEmail, RenewalPolicy,
};
use user_service::usecase::{EmailDispatchSettings, EmailQueueHealth, EnqueueOutcome};
use uuid::Uuid;

const JWT_ISSUER: &str = "component-test";
const ADMIN_ID: Uuid = Uuid::from_u128(0x6f1c7a520d1e4a6b9a532f6d0c1b7e11);

struct TestApp {
    api: Api,
    app: App,
    payment: Arc<ScriptedPayment>,
    email: Arc<ScriptedEmail>,
    server: JoinHandle<()>,
    db: TestDb,
}

impl Drop for TestApp {
    fn drop(&mut self) {
        self.server.abort();
    }
}

async fn spawn_app() -> TestApp {
    spawn_app_with_mailer(Arc::new(LogMailer)).await
}

async fn spawn_app_with_mailer(mailer: Arc<dyn Mailer>) -> TestApp {
    spawn_app_with_dispatch(mailer, EmailDispatchSettings::default()).await
}

async fn spawn_app_with_dispatch(
    mailer: Arc<dyn Mailer>,
    email_dispatch: EmailDispatchSettings,
) -> TestApp {
    let db = new_database().await;
    let payment = ScriptedPayment::approving();
    let email = ScriptedEmail::new();
    let app = App::new(
        db.pool.clone(),
        AppConfig {
            jwt_keys: JwtKeys::from_pem(&jwt_keys().private_pem, &jwt_keys().public_pem).unwrap(),
            jwt_issuer: JWT_ISSUER.to_string(),
            renewal_policy: RenewalPolicy::default(),
            admin_user_ids: HashSet::from([ADMIN_ID]),
            email_dispatch,
        },
        Gateways {
            payment: payment.clone(),
            email: email.clone(),
            mailer,
        },
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let router = build_router(app.state.clone());
    let server = tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });
    TestApp {
        api: Api::new(base),
        app,
        payment,
        email,
        server,
        db,
    }
}

fn date(value: &Value) -> NaiveDate {
    value.as_str().unwrap().parse().unwrap()
}

#[derive(Serialize)]
struct Claims {
    iss: String,
    sub: String,
    exp: i64,
}

fn forged_token(user_id: Uuid, keys: &TestKeys, issuer: &str, expires_in_secs: i64) -> String {
    let claims = Claims {
        iss: issuer.to_string(),
        sub: user_id.to_string(),
        exp: Utc::now().timestamp() + expires_in_secs,
    };
    encode(
        &Header::new(Algorithm::RS256),
        &claims,
        &EncodingKey::from_rsa_pem(&keys.private_pem).unwrap(),
    )
    .unwrap()
}

fn token_signed_with_the_public_key(user_id: Uuid) -> String {
    let claims = Claims {
        iss: JWT_ISSUER.to_string(),
        sub: user_id.to_string(),
        exp: Utc::now().timestamp() + 3600,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(&jwt_keys().public_pem).unwrap(),
    )
    .unwrap()
}

impl TestApp {
    async fn deliver(
        &self,
        event_type: &str,
        event_id: Uuid,
        payload: &Value,
    ) -> Result<(), HandlerError> {
        let handler = self.app.booking_stars_handler();
        let bytes = serde_json::to_vec(payload).unwrap();
        match handler.parse(event_type, Some(&event_id.to_string()), Some(&bytes)) {
            Parsed::Event(event) => handler.handle(&event).await,
            _ => panic!("{event_type} was not parsed into an event"),
        }
    }

    async fn deliver_ticketed(
        &self,
        event_type: &str,
        payload: &Value,
    ) -> Result<(), HandlerError> {
        let handler = self.app.event_events_handler();
        let bytes = serde_json::to_vec(payload).unwrap();
        match handler.parse(event_type, None, Some(&bytes)) {
            Parsed::Event(event) => handler.handle(&event).await,
            _ => panic!("{event_type} was not parsed into an event"),
        }
    }

    async fn confirm_booking(&self, user_id: Uuid, ticketed_event_id: Uuid) -> Value {
        let booking = booking_event_payload(Uuid::new_v4(), user_id, ticketed_event_id);
        let result = self
            .deliver("BookingConfirmed", Uuid::new_v4(), &booking)
            .await;
        assert!(result.is_ok());
        booking
    }

    async fn reschedule_emails(&self) -> Vec<(Uuid, Uuid, String)> {
        sqlx::query_as(
            "SELECT source_event_id, user_id, status FROM email_notifications \
             WHERE kind = 'event_rescheduled'",
        )
        .fetch_all(&self.db.pool)
        .await
        .unwrap()
    }

    async fn membership(&self, account: &Account) -> (Value, Vec<(String, i64)>) {
        let (_, membership) = self
            .api
            .get("/api/v1/membership", Some(&account.token))
            .await;
        let (_, history) = self
            .api
            .get("/api/v1/membership/transactions", Some(&account.token))
            .await;
        let transactions = history["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|t| {
                (
                    t["kind"].as_str().unwrap().to_string(),
                    t["stars"].as_i64().unwrap(),
                )
            })
            .collect();
        (membership, transactions)
    }

    async fn due_subscription(&self, account: &Account) -> Value {
        let subscription = self.api.subscribe(&account.token).await;
        let id: Uuid = subscription["id"].as_str().unwrap().parse().unwrap();
        sqlx::query("UPDATE subscriptions SET current_period_end = CURRENT_DATE - 1 WHERE id = $1")
            .bind(id)
            .execute(&self.db.pool)
            .await
            .unwrap();
        self.subscription(account, &subscription["id"]).await
    }

    async fn subscription(&self, account: &Account, id: &Value) -> Value {
        let (status, subscription) = self
            .api
            .get(
                &format!("/api/v1/subscriptions/{}", id.as_str().unwrap()),
                Some(&account.token),
            )
            .await;
        assert_eq!(status, 200, "{subscription}");
        subscription
    }

    async fn job_a(&self) -> EnqueueOutcome {
        self.app.enqueue_due_renewals.execute().await.unwrap()
    }

    async fn job_b(&self) {
        run_renewal_batch(
            &self.app.process_renewal,
            &self.app.send_dunning_email,
            10,
            chrono::Duration::seconds(900),
        )
        .await;
    }

    async fn attempt(&self, subscription_id: &Value) -> (String, i32, i32, Option<String>) {
        let id: Uuid = subscription_id.as_str().unwrap().parse().unwrap();
        sqlx::query_as(
            "SELECT status, attempt_count, dunning_attempt_count, provider_charge_id \
             FROM renewal_attempts WHERE subscription_id = $1",
        )
        .bind(id)
        .fetch_one(&self.db.pool)
        .await
        .unwrap()
    }

    async fn make_attempt_due(&self, subscription_id: &Value) {
        let id: Uuid = subscription_id.as_str().unwrap().parse().unwrap();
        sqlx::query(
            "UPDATE renewal_attempts SET next_attempt_at = now(), \
             dunning_due_at = CASE WHEN dunning_due_at IS NULL THEN NULL ELSE now() END \
             WHERE subscription_id = $1",
        )
        .bind(id)
        .execute(&self.db.pool)
        .await
        .unwrap();
    }

    async fn retry(&self, account: &Account, subscription: &Value) -> u16 {
        let path = format!(
            "/api/v1/subscriptions/{}/retry-renewal",
            subscription["id"].as_str().unwrap()
        );
        self.api
            .send(reqwest::Method::POST, &path, Some(&account.token), None)
            .await
            .0
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_user_registers_logs_in_and_reads_their_profile_and_the_events_are_published() {
    let app = spawn_app().await;
    let email = common::unique_email();

    let (status, registered) = app.api.register(&email, PASSWORD).await;
    assert_eq!(status, 201);
    assert_eq!(registered["email"], email.as_str());
    assert!(registered.get("password_hash").is_none());
    let id = registered["id"].as_str().unwrap().to_string();

    let (status, session) = app.api.login(&email, PASSWORD).await;
    assert_eq!(status, 200);
    let token = session["token"].as_str().unwrap();

    let (status, profile) = app
        .api
        .get(&format!("/api/v1/users/{id}"), Some(token))
        .await;
    assert_eq!((status, profile["email"].clone()), (200, json!(email)));
    let stored: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE email = $1")
        .bind(&email)
        .fetch_one(&app.db.pool)
        .await
        .unwrap();
    assert!(stored.starts_with("$argon2") && !stored.contains(PASSWORD));

    let created = published_of(&app.db.pool, "UserCreated").await;
    assert_eq!(created.len(), 1);
    assert_eq!(created[0].aggregate_type, "user");
    assert_eq!(created[0].aggregate_id.to_string(), id);
    assert_eq!(created[0].payload["email"], email.as_str());
    assert_eq!(created[0].payload["user_id"], id.as_str());
    let logged_in = published_of(&app.db.pool, "UserLoggedIn").await;
    assert_eq!(logged_in.len(), 1);
    assert_eq!(logged_in[0].aggregate_id.to_string(), id);
    assert_eq!(logged_in[0].payload["email"], email.as_str());
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn bad_credentials_and_bad_input_are_rejected_without_publishing_anything_extra() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let before = published_events(&app.db.pool).await.len();

    let (duplicate, _) = app.api.register(&account.email, "another-password-1").await;
    let (invalid_email, _) = app.api.register("not-an-email", PASSWORD).await;
    let (wrong_password, wrong_body) = app.api.login(&account.email, "not-the-password").await;
    let (unknown_user, unknown_body) = app.api.login("nobody@example.com", PASSWORD).await;
    let (missing_user, _) = app
        .api
        .get(
            &format!("/api/v1/users/{}", Uuid::new_v4()),
            Some(&account.token),
        )
        .await;
    let (malformed, _) = app
        .api
        .http
        .post(format!("{}/api/v1/auth/register", app.api.base))
        .header("content-type", "application/json")
        .body("{not json")
        .send()
        .await
        .map(|r| (r.status().as_u16(), ()))
        .unwrap();

    assert_eq!((duplicate, invalid_email), (400, 400));
    assert_eq!((wrong_password, unknown_user), (401, 401));
    assert_eq!(wrong_body, unknown_body);
    assert_eq!(missing_user, 404);
    assert_eq!(malformed, 400);
    assert_eq!(published_events(&app.db.pool).await.len(), before);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn subscriptions_need_a_valid_token_are_validated_and_stay_private_to_their_owner() {
    let app = spawn_app().await;
    let alice = app.api.signup().await;
    let bob = app.api.signup().await;
    let path = "/api/v1/subscriptions";

    let forged = [
        forged_token(alice.id, &TestKeys::generate(), JWT_ISSUER, 3600),
        forged_token(alice.id, jwt_keys(), "someone-else", 3600),
        forged_token(alice.id, jwt_keys(), JWT_ISSUER, -3600),
        token_signed_with_the_public_key(alice.id),
        "not.a.jwt".to_string(),
    ];
    let (anonymous, _) = app.api.get(path, None).await;
    assert_eq!(anonymous, 401);
    for token in &forged {
        let (status, _) = app.api.get(path, Some(token)).await;
        assert_eq!(status, 401, "{token}");
    }

    let created = app.api.subscribe(&alice.token).await;
    assert_eq!(created["status"], "active");
    assert_eq!(created["user_id"], alice.id.to_string());
    assert_eq!(created["billing_interval"], "month");
    let expected_end = Utc::now()
        .date_naive()
        .checked_add_months(Months::new(1))
        .unwrap();
    assert!(
        (date(&created["current_period_end"]) - expected_end)
            .num_days()
            .abs()
            <= 1
    );
    let id = created["id"].as_str().unwrap();

    let (own, _) = app
        .api
        .get(&format!("{path}/{id}"), Some(&alice.token))
        .await;
    let (stranger, _) = app.api.get(&format!("{path}/{id}"), Some(&bob.token)).await;
    assert_eq!((own, stranger), (200, 404));
    let (_, alices) = app.api.get(path, Some(&alice.token)).await;
    let (_, bobs) = app.api.get(path, Some(&bob.token)).await;
    assert_eq!(alices["pagination"]["total"], 1);
    assert_eq!(bobs["pagination"]["total"], 0);

    let mut refused = Vec::new();
    for (field, value) in [
        ("billing_interval", json!("weekly")),
        ("plan_id", json!("  ")),
        ("plan_id", json!("enterprise")),
        ("payment_method_id", json!("pm_someone_else")),
        ("payment_method_id", json!("pm_provider_down")),
    ] {
        let mut body = Api::subscription_request();
        body[field] = value;
        refused.push(app.api.post(path, Some(&alice.token), body).await.0);
    }
    assert_eq!(refused, [400, 400, 400, 400, 503]);
    let (_, after) = app.api.get(path, Some(&alice.token)).await;
    assert_eq!(after["pagination"]["total"], 1);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_server_catalog_sets_the_price_whatever_the_client_sends() {
    let app = spawn_app().await;
    let account = app.api.signup().await;

    for (plan, interval, price) in [
        ("basic", "month", 999),
        ("basic", "year", 9990),
        ("pro", "month", 1999),
        ("pro", "year", 19990),
    ] {
        let mut body = Api::subscription_request();
        body["plan_id"] = json!(plan);
        body["billing_interval"] = json!(interval);
        body["price_minor"] = json!(0);
        body["currency"] = json!("VND");

        let (status, created) = app
            .api
            .post("/api/v1/subscriptions", Some(&account.token), body)
            .await;

        assert_eq!(status, 201, "{created}");
        assert_eq!(
            (&created["price_minor"], &created["currency"]),
            (&json!(price), &json!("USD")),
            "{plan}/{interval}"
        );
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_renewal_retry_is_queued_once_and_refused_for_strangers_and_canceled_subscriptions() {
    let app = spawn_app().await;
    let owner = app.api.signup().await;
    let stranger = app.api.signup().await;
    let subscription = app.api.subscribe(&owner.token).await;
    let id = subscription["id"].as_str().unwrap();
    let retry = format!("/api/v1/subscriptions/{id}/retry-renewal");

    let not_due = app.retry(&owner, &subscription).await;
    assert_eq!(not_due, 409);
    sqlx::query("UPDATE subscriptions SET current_period_end = CURRENT_DATE - 1")
        .execute(&app.db.pool)
        .await
        .unwrap();
    let subscription = app.subscription(&owner, &subscription["id"]).await;

    let (first, queued) = app
        .api
        .send(reqwest::Method::POST, &retry, Some(&owner.token), None)
        .await;
    let (second, _) = app
        .api
        .send(reqwest::Method::POST, &retry, Some(&owner.token), None)
        .await;
    let (foreign, _) = app
        .api
        .send(reqwest::Method::POST, &retry, Some(&stranger.token), None)
        .await;
    assert_eq!((first, second, foreign), (202, 202, 404));
    assert_eq!(queued["status"], "failed_retryable");
    assert_eq!(queued["period_end"], subscription["current_period_end"]);
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM renewal_attempts")
        .fetch_one(&app.db.pool)
        .await
        .unwrap();
    assert_eq!(rows, 1);

    sqlx::query("UPDATE subscriptions SET status = 'canceled'")
        .execute(&app.db.pool)
        .await
        .unwrap();
    let (canceled, _) = app
        .api
        .send(reqwest::Method::POST, &retry, Some(&owner.token), None)
        .await;
    assert_eq!(canceled, 409);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_approved_charge_renews_one_period_once_and_publishes_subscription_renewed() {
    let app = spawn_app().await;
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;
    let period_end = date(&due["current_period_end"]);

    assert!(matches!(app.job_a().await, EnqueueOutcome::Enqueued(1)));
    assert!(matches!(app.job_a().await, EnqueueOutcome::Enqueued(0)));
    app.job_b().await;
    app.job_b().await;

    let renewed = app.subscription(&owner, &due["id"]).await;
    assert_eq!(renewed["status"], "active");
    assert_eq!(
        date(&renewed["current_period_end"]),
        period_end.checked_add_months(Months::new(1)).unwrap()
    );
    let charges = app.payment.requests();
    assert_eq!(
        charges.len(),
        1,
        "a renewed period must never be charged twice"
    );
    assert_eq!(
        charges[0].idempotency_key,
        format!("renew:{}:{period_end}", due["id"].as_str().unwrap())
    );
    assert_eq!(
        (
            charges[0].amount_minor,
            charges[0].currency.as_str(),
            charges[0].payment_method_id.as_str()
        ),
        (1999, "USD", "pm_card_visa")
    );
    let (status, attempts, _, charge_id) = app.attempt(&due["id"]).await;
    assert_eq!(
        (status.as_str(), charge_id.as_deref(), attempts),
        ("succeeded", Some("ch_scripted"), 1)
    );
    assert!(matches!(app.job_a().await, EnqueueOutcome::Enqueued(0)));

    let events = published_of(&app.db.pool, "SubscriptionRenewed").await;
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].aggregate_type, "subscription");
    assert_eq!(
        events[0].aggregate_id.to_string(),
        due["id"].as_str().unwrap()
    );
    let payload = &events[0].payload;
    assert_eq!(payload["user_id"], owner.id.to_string());
    assert_eq!(payload["plan_id"], "pro");
    assert_eq!(payload["period_start"], period_end.to_string());
    assert_eq!(payload["new_period_end"], renewed["current_period_end"]);
    assert_eq!(payload["amount_minor"], 1999);
    assert_eq!(payload["currency"], "USD");
    assert_eq!(payload["provider_charge_id"], "ch_scripted");
    assert_eq!(payload["attempt_count"], 1);
    assert!(app.email.sent().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_declined_card_starts_dunning_with_one_event_and_one_email_per_decline() {
    let app = spawn_app().await;
    app.payment
        .always(Charge::Declined("insufficient_funds".to_string()));
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;

    app.job_a().await;
    app.job_b().await;
    app.job_b().await;

    let after = app.subscription(&owner, &due["id"]).await;
    assert_eq!(after["status"], "past_due");
    assert_eq!(after["current_period_end"], due["current_period_end"]);
    assert_eq!(app.payment.requests().len(), 1);
    let row = app.attempt(&due["id"]).await;
    assert_eq!((row.0.as_str(), row.2), ("failed_permanent", 1));

    let failed = published_of(&app.db.pool, "SubscriptionPaymentFailed").await;
    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0].payload["decline_code"], "insufficient_funds");
    assert_eq!(failed[0].payload["dunning_attempt"], 1);
    assert_eq!(failed[0].payload["dunning_max"], 4);
    assert_eq!(failed[0].payload["period_end"], due["current_period_end"]);
    assert_eq!(failed[0].payload["user_id"], owner.id.to_string());
    let next_attempt: chrono::DateTime<Utc> = failed[0].payload["next_attempt_at"]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    let wait = next_attempt - Utc::now();
    assert!(
        wait > chrono::Duration::hours(23) && wait <= chrono::Duration::days(1),
        "the next charge is a day after this decline, got {wait}"
    );
    assert!(published_of(&app.db.pool, "SubscriptionRenewed")
        .await
        .is_empty());
    assert!(published_of(&app.db.pool, "SubscriptionCanceled")
        .await
        .is_empty());

    let sent = app.email.sent();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].idempotency_key, failed[0].id);
    assert_eq!(sent[0].to_user_id, owner.id);
    assert_eq!(sent[0].template, "dunning_card_declined");
    assert_eq!((sent[0].dunning_attempt, sent[0].dunning_max), (1, 4));
    app.app
        .send_dunning_email
        .execute(sent[0].clone())
        .await
        .unwrap();
    assert_eq!(
        app.email.sent().len(),
        1,
        "the ledger must make a re-send a no-op"
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_persistent_provider_outage_backs_off_then_gives_up_without_events_or_emails() {
    let app = spawn_app().await;
    app.payment
        .always(Charge::Transient("provider returned 503".to_string()));
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;
    app.job_a().await;

    app.job_b().await;
    app.job_b().await;

    assert_eq!(
        app.payment.requests().len(),
        1,
        "the backoff must stop the charge being hammered"
    );
    let (status, attempts, _, _) = app.attempt(&due["id"]).await;
    assert_eq!((status.as_str(), attempts), ("failed_retryable", 1));
    let wait: f64 = sqlx::query_scalar(
        "SELECT extract(epoch FROM next_attempt_at - now())::float8 FROM renewal_attempts",
    )
    .fetch_one(&app.db.pool)
    .await
    .unwrap();
    assert!(
        wait > 5.0 * 3600.0 && wait < 7.0 * 3600.0,
        "first backoff is about 6h, got {wait}s"
    );
    assert_eq!(
        app.subscription(&owner, &due["id"]).await["status"],
        "active"
    );

    for _ in 0..2 {
        app.make_attempt_due(&due["id"]).await;
        app.job_b().await;
    }

    let (status, attempts, dunning, _) = app.attempt(&due["id"]).await;
    assert_eq!((status.as_str(), attempts, dunning), ("given_up", 3, 0));
    assert_eq!(
        app.subscription(&owner, &due["id"]).await["status"],
        "past_due"
    );
    assert_eq!(app.payment.requests().len(), 3);
    assert!(published_events(&app.db.pool)
        .await
        .iter()
        .all(|e| e.aggregate_type == "user"));
    assert!(app.email.sent().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_charge_wedged_in_charging_is_reaped_and_recharged_under_the_same_idempotency_key() {
    let app = spawn_app().await;
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;
    app.job_a().await;
    sqlx::query(
        "UPDATE renewal_attempts SET status = 'charging', attempt_count = 1, \
         updated_at = now() - interval '20 minutes'",
    )
    .execute(&app.db.pool)
    .await
    .unwrap();
    let stored_key: String = sqlx::query_scalar("SELECT idempotency_key FROM renewal_attempts")
        .fetch_one(&app.db.pool)
        .await
        .unwrap();

    app.job_b().await;

    let requests = app.payment.requests();
    assert_eq!(requests.len(), 1);
    assert_eq!(requests[0].idempotency_key, stored_key);
    let (status, attempts, _, charge_id) = app.attempt(&due["id"]).await;
    assert_eq!((status.as_str(), attempts), ("succeeded", 2));
    assert!(charge_id.is_some());
    assert_eq!(
        published_of(&app.db.pool, "SubscriptionRenewed")
            .await
            .len(),
        1
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_profile_is_visible_only_to_its_owner_and_admins_and_only_admins_list_users() {
    let app = spawn_app().await;
    let owner = app.api.signup().await;
    let stranger = app.api.signup().await;
    let admin = forged_token(ADMIN_ID, jwt_keys(), JWT_ISSUER, 3600);
    let profile = format!("/api/v1/users/{}", owner.id);

    let (anonymous, _) = app.api.get(&profile, None).await;
    let (as_owner, _) = app.api.get(&profile, Some(&owner.token)).await;
    let (as_stranger, hidden) = app.api.get(&profile, Some(&stranger.token)).await;
    let (as_admin, seen) = app.api.get(&profile, Some(&admin)).await;
    assert_eq!(
        (anonymous, as_owner, as_stranger, as_admin),
        (401, 200, 404, 200)
    );
    assert!(hidden.get("email").is_none());
    assert_eq!(seen["email"], owner.email.as_str());

    let (anonymous_list, _) = app.api.get("/api/v1/users", None).await;
    let (customer_list, refused) = app.api.get("/api/v1/users", Some(&owner.token)).await;
    let (admin_list, page) = app.api.get("/api/v1/users", Some(&admin)).await;
    assert_eq!((anonymous_list, customer_list, admin_list), (401, 403, 200));
    assert!(refused.get("data").is_none());
    assert_eq!(page["pagination"]["total"], 2);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn registration_refuses_weak_passwords_and_treats_addresses_case_insensitively() {
    let app = spawn_app().await;

    for password in ["", "short12"] {
        let (status, body) = app.api.register(&common::unique_email(), password).await;
        assert_eq!(status, 400, "{password:?}: {body}");
    }
    for email in [
        "@",
        "ada@",
        "@example.com",
        "a da@example.com",
        "ada@@example.com",
    ] {
        let (status, body) = app.api.register(email, PASSWORD).await;
        assert_eq!(status, 400, "{email:?}: {body}");
    }
    let (status, registered) = app
        .api
        .register("  Ada.Lovelace@Example.COM ", PASSWORD)
        .await;
    assert_eq!(
        (status, registered["email"].clone()),
        (201, json!("ada.lovelace@example.com"))
    );
    let (duplicate, _) = app.api.register("ADA.LOVELACE@example.com", PASSWORD).await;
    let (login, session) = app.api.login("ada.LOVELACE@example.com", PASSWORD).await;
    assert_eq!((duplicate, login), (400, 200), "{session}");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn repeated_failed_logins_lock_the_account_until_the_window_has_passed() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let bystander = app.api.signup().await;

    for attempt in 1..=10 {
        let (status, _) = app.api.login(&account.email, "not-the-password").await;
        assert_eq!(status, 401, "attempt {attempt}");
    }
    let (locked, _) = app.api.login(&account.email, PASSWORD).await;
    let (relabelled, _) = app.api.login(&account.email.to_uppercase(), PASSWORD).await;
    let (other, _) = app.api.login(&bystander.email, PASSWORD).await;
    assert_eq!((locked, relabelled, other), (429, 429, 200));

    sqlx::query("UPDATE login_attempts SET window_started_at = now() - interval '16 minutes'")
        .execute(&app.db.pool)
        .await
        .unwrap();
    let (after_window, _) = app.api.login(&account.email, PASSWORD).await;
    assert_eq!(after_window, 200);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_database_failure_is_answered_without_the_driver_message() {
    let app = spawn_app().await;
    app.db.pool.close().await;

    let (register, registered) = app.api.register(&common::unique_email(), PASSWORD).await;
    let (login, session) = app.api.login("ada@example.com", PASSWORD).await;

    let hidden = json!({ "error": "internal server error" });
    assert_eq!((register, registered), (500, hidden.clone()));
    assert_eq!((login, session), (500, hidden));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_declining_card_is_charged_once_per_dunning_step_and_then_canceled() {
    let app = spawn_app().await;
    app.payment
        .always(Charge::Declined("insufficient_funds".to_string()));
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;
    sqlx::query("UPDATE subscriptions SET current_period_end = CURRENT_DATE - 30")
        .execute(&app.db.pool)
        .await
        .unwrap();
    app.job_a().await;

    for step in 1..=5 {
        app.job_b().await;
        app.job_b().await;
        assert_eq!(app.payment.requests().len(), step, "one charge per step");
        app.make_attempt_due(&due["id"]).await;
    }
    app.job_b().await;

    let keys: HashSet<String> = app
        .payment
        .requests()
        .into_iter()
        .map(|charge| charge.idempotency_key)
        .collect();
    assert_eq!((app.payment.requests().len(), keys.len()), (5, 5));
    assert_eq!(
        app.subscription(&owner, &due["id"]).await["status"],
        "canceled"
    );
    let failed = published_of(&app.db.pool, "SubscriptionPaymentFailed").await;
    assert_eq!(failed.len(), 4);
    assert_eq!(app.email.sent().len(), 4);
    assert_eq!(
        published_of(&app.db.pool, "SubscriptionCanceled")
            .await
            .len(),
        1
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_past_due_subscription_survives_an_outage_and_a_manual_retry_recovers_it() {
    let app = spawn_app().await;
    app.payment
        .then(Charge::Declined("insufficient_funds".to_string()));
    app.payment
        .then(Charge::Declined("insufficient_funds".to_string()));
    app.payment
        .then(Charge::Transient("provider returned 503".to_string()));
    let owner = app.api.signup().await;
    let due = app.due_subscription(&owner).await;
    let period_end = date(&due["current_period_end"]);
    app.job_a().await;
    app.job_b().await;

    let early = app.retry(&owner, &due).await;
    app.job_b().await;
    let again = app.retry(&owner, &due).await;
    assert_eq!((early, again), (202, 409));
    let (status, charges, steps, _) = app.attempt(&due["id"]).await;
    assert_eq!(
        (status.as_str(), charges, steps),
        ("failed_permanent", 2, 1),
        "a declined manual retry must not use up a dunning step"
    );
    assert_eq!(app.email.sent().len(), 1);

    app.make_attempt_due(&due["id"]).await;
    app.job_b().await;
    assert_eq!(app.attempt(&due["id"]).await.0, "failed_retryable");
    assert_eq!(
        app.subscription(&owner, &due["id"]).await["status"],
        "past_due"
    );

    assert_eq!(app.retry(&owner, &due).await, 202);
    app.job_b().await;

    let recovered = app.subscription(&owner, &due["id"]).await;
    assert_eq!(recovered["status"], "active");
    assert_eq!(
        date(&recovered["current_period_end"]),
        period_end.checked_add_months(Months::new(1)).unwrap()
    );
    assert_eq!(app.payment.requests().len(), 4);
    assert_eq!(app.retry(&owner, &due).await, 409);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_member_reads_their_tier_and_a_user_with_no_history_reads_as_bronze() {
    let app = spawn_app().await;
    let newcomer = app.api.signup().await;
    let regular = app.api.signup().await;
    sqlx::query("INSERT INTO memberships (user_id, balance, qualifying_stars) VALUES ($1, 20, 60)")
        .bind(regular.id)
        .execute(&app.db.pool)
        .await
        .unwrap();

    for path in ["/api/v1/membership", "/api/v1/membership/transactions"] {
        let (anonymous, _) = app.api.get(path, None).await;
        let (forged, _) = app.api.get(path, Some("not.a.jwt")).await;
        assert_eq!((anonymous, forged), (401, 401), "{path}");
    }
    let (status, fresh) = app
        .api
        .get("/api/v1/membership", Some(&newcomer.token))
        .await;
    assert_eq!(status, 200, "{fresh}");
    assert_eq!(
        fresh,
        json!({
            "tier": "bronze",
            "balance": 0,
            "qualifying_stars": 0,
            "next_tier": { "tier": "silver", "stars_needed": 50 },
            "max_discount_percent": 10,
            "redeem_step": { "stars": 10, "percent": 5 }
        })
    );
    let (status, silver) = app
        .api
        .get("/api/v1/membership", Some(&regular.token))
        .await;
    assert_eq!(status, 200, "{silver}");
    assert_eq!(
        silver,
        json!({
            "tier": "silver",
            "balance": 20,
            "qualifying_stars": 60,
            "next_tier": { "tier": "gold", "stars_needed": 90 },
            "max_discount_percent": 15,
            "redeem_step": { "stars": 10, "percent": 5 }
        })
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn each_user_pages_through_only_their_own_star_history() {
    let app = spawn_app().await;
    let alice = app.api.signup().await;
    let bob = app.api.signup().await;
    for (user_id, rows) in [(alice.id, 21), (bob.id, 1)] {
        sqlx::query(
            "INSERT INTO star_transactions (user_id, booking_id, kind, stars, created_at) \
             SELECT $1, gen_random_uuid(), 'earned', n, now() - make_interval(mins => $2 - n) \
             FROM generate_series(1, $2) AS n",
        )
        .bind(user_id)
        .bind(rows)
        .execute(&app.db.pool)
        .await
        .unwrap();
    }
    let path = "/api/v1/membership/transactions";

    let (status, first) = app.api.get(path, Some(&alice.token)).await;
    assert_eq!(status, 200, "{first}");
    assert_eq!(
        first["pagination"],
        json!({ "limit": 20, "offset": 0, "total": 21, "has_more": true })
    );
    assert_eq!(first["data"].as_array().unwrap().len(), 20);
    assert_eq!(first["data"][0]["stars"], 21);
    assert_eq!(first["data"][0]["kind"], "earned");
    assert_eq!(first["data"][0]["event_id"], Value::Null);
    for field in ["id", "booking_id", "created_at"] {
        assert!(first["data"][0][field].is_string(), "{field}: {first}");
    }

    let (_, last) = app
        .api
        .get(&format!("{path}?limit=500&offset=20"), Some(&alice.token))
        .await;
    assert_eq!(
        last["pagination"],
        json!({ "limit": 100, "offset": 20, "total": 21, "has_more": false })
    );
    assert_eq!(last["data"][0]["stars"], 1);

    let (_, bobs) = app
        .api
        .get(&format!("{path}?user_id={}", alice.id), Some(&bob.token))
        .await;
    assert_eq!(bobs["pagination"]["total"], 1);

    for query in ["limit=0", "offset=-1", "limit=abc"] {
        let (status, _) = app
            .api
            .get(&format!("{path}?{query}"), Some(&alice.token))
            .await;
        assert_eq!(status, 400, "{query}");
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_first_confirmed_booking_grants_ten_stars_once_even_when_the_event_is_redelivered() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let payload = booking_event_payload(Uuid::new_v4(), account.id, Uuid::new_v4());
    let event_id = Uuid::new_v4();

    assert!(app
        .deliver("BookingConfirmed", event_id, &payload)
        .await
        .is_ok());
    assert!(app
        .deliver("BookingConfirmed", event_id, &payload)
        .await
        .is_ok());

    let (membership, transactions) = app.membership(&account).await;
    assert_eq!(membership["balance"], 10);
    assert_eq!(membership["qualifying_stars"], 10);
    assert_eq!(transactions, vec![("earned".to_string(), 10)]);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn cancelling_both_bookings_for_one_event_revokes_its_stars_once_and_a_foreign_cancel_is_refused(
) {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let stranger = app.api.signup().await;
    let ticketed_event_id = Uuid::new_v4();
    let first = booking_event_payload(Uuid::new_v4(), account.id, ticketed_event_id);
    let second = booking_event_payload(Uuid::new_v4(), account.id, ticketed_event_id);
    for payload in [&first, &second] {
        let result = app
            .deliver("BookingConfirmed", Uuid::new_v4(), payload)
            .await;
        assert!(result.is_ok());
    }
    assert_eq!(app.membership(&account).await.0["balance"], 10);

    let first_cancelled = app
        .deliver("BookingCancelled", Uuid::new_v4(), &first)
        .await;
    assert!(first_cancelled.is_ok());
    assert_eq!(app.membership(&account).await.0["balance"], 10);

    let foreign = booking_event_payload(
        second["booking_id"].as_str().unwrap().parse().unwrap(),
        stranger.id,
        ticketed_event_id,
    );
    let refused = app
        .deliver("BookingCancelled", Uuid::new_v4(), &foreign)
        .await;
    assert!(matches!(refused, Err(HandlerError::Permanent(_))));
    assert_eq!(app.membership(&account).await.0["balance"], 10);

    let last_event = Uuid::new_v4();
    for _ in 0..2 {
        let result = app.deliver("BookingCancelled", last_event, &second).await;
        assert!(result.is_ok());
    }

    let (membership, transactions) = app.membership(&account).await;
    assert_eq!(membership["balance"], 0);
    assert_eq!(membership["qualifying_stars"], 0);
    assert_eq!(
        transactions,
        vec![("revoked".to_string(), -10), ("earned".to_string(), 10)]
    );
    assert_eq!(app.membership(&stranger).await.0["balance"], 0);
}

fn redemption_request(request_id: Uuid, booking_id: Uuid, user_id: Uuid, stars: i64) -> Value {
    json!({
        "event_id": request_id,
        "booking_id": booking_id,
        "user_id": user_id,
        "ticketed_event_id": Uuid::new_v4(),
        "stars": stars,
        "occurred_at": "2030-05-01T12:00:00Z"
    })
}

impl TestApp {
    async fn earn_stars_from_bookings(&self, account: &Account, bookings: usize) {
        for _ in 0..bookings {
            let payload = booking_event_payload(Uuid::new_v4(), account.id, Uuid::new_v4());
            let result = self
                .deliver("BookingConfirmed", Uuid::new_v4(), &payload)
                .await;
            assert!(result.is_ok());
        }
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_redemption_spends_the_stars_and_publishes_stars_redeemed_once_even_when_redelivered() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    app.earn_stars_from_bookings(&account, 2).await;
    let booking_id = Uuid::new_v4();
    let request_id = Uuid::new_v4();
    let request = redemption_request(request_id, booking_id, account.id, 20);

    for _ in 0..2 {
        let result = app
            .deliver("StarRedemptionRequested", request_id, &request)
            .await;
        assert!(result.is_ok());
    }

    let (membership, transactions) = app.membership(&account).await;
    assert_eq!(membership["balance"], 0);
    assert_eq!(
        transactions,
        vec![
            ("redeemed".to_string(), -20),
            ("earned".to_string(), 10),
            ("earned".to_string(), 10)
        ]
    );
    let answers = published_of(&app.db.pool, "StarsRedeemed").await;
    assert_eq!(answers.len(), 1);
    assert_eq!(answers[0].aggregate_id, booking_id);
    assert_eq!(answers[0].aggregate_type, "membership");
    let payload = &answers[0].payload;
    assert_eq!(payload["booking_id"], booking_id.to_string());
    assert_eq!(payload["user_id"], account.id.to_string());
    assert_eq!(payload["request_id"], request_id.to_string());
    assert_eq!(payload["stars"], 20);
    assert_eq!(payload["discount_percent"], 10);
    assert!(payload["event_id"].is_string() && payload["occurred_at"].is_string());
    assert_eq!(
        published_of(&app.db.pool, "StarRedemptionRejected")
            .await
            .len(),
        0
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_request_for_more_stars_than_the_balance_is_rejected_and_deducts_nothing() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    app.earn_stars_from_bookings(&account, 1).await;
    let booking_id = Uuid::new_v4();
    let request_id = Uuid::new_v4();
    let request = redemption_request(request_id, booking_id, account.id, 20);

    let result = app
        .deliver("StarRedemptionRequested", request_id, &request)
        .await;

    assert!(result.is_ok());
    let (membership, transactions) = app.membership(&account).await;
    assert_eq!(membership["balance"], 10);
    assert_eq!(transactions, vec![("earned".to_string(), 10)]);
    let answers = published_of(&app.db.pool, "StarRedemptionRejected").await;
    assert_eq!(answers.len(), 1);
    assert_eq!(answers[0].aggregate_id, booking_id);
    assert_eq!(answers[0].aggregate_type, "membership");
    assert_eq!(answers[0].payload["reason"], "insufficient_stars");
    assert_eq!(answers[0].payload["request_id"], request_id.to_string());
    assert_eq!(answers[0].payload["user_id"], account.id.to_string());
    assert_eq!(answers[0].payload["stars"], 20);
    assert_eq!(published_of(&app.db.pool, "StarsRedeemed").await.len(), 0);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_request_for_a_cancelled_booking_deducts_nothing_and_one_for_another_users_booking_is_dead_lettered(
) {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let stranger = app.api.signup().await;
    app.earn_stars_from_bookings(&account, 1).await;
    let booking = booking_event_payload(Uuid::new_v4(), account.id, Uuid::new_v4());
    let booking_id: Uuid = booking["booking_id"].as_str().unwrap().parse().unwrap();
    for event_type in ["BookingConfirmed", "BookingCancelled"] {
        let result = app.deliver(event_type, Uuid::new_v4(), &booking).await;
        assert!(result.is_ok());
    }
    assert_eq!(app.membership(&account).await.0["balance"], 10);

    let late_id = Uuid::new_v4();
    let late = redemption_request(late_id, booking_id, account.id, 10);
    let result = app.deliver("StarRedemptionRequested", late_id, &late).await;
    assert!(result.is_ok());

    let foreign_id = Uuid::new_v4();
    let foreign = redemption_request(foreign_id, booking_id, stranger.id, 10);
    let refused = app
        .deliver("StarRedemptionRequested", foreign_id, &foreign)
        .await;
    assert!(matches!(refused, Err(HandlerError::Permanent(_))));

    assert_eq!(app.membership(&account).await.0["balance"], 10);
    assert_eq!(app.membership(&stranger).await.0["balance"], 0);
    let answers = published_of(&app.db.pool, "StarRedemptionRejected").await;
    assert_eq!(answers.len(), 1);
    assert_eq!(answers[0].aggregate_id, booking_id);
    assert_eq!(answers[0].payload["reason"], "booking_closed");
    assert_eq!(answers[0].payload["request_id"], late_id.to_string());
    assert_eq!(published_of(&app.db.pool, "StarsRedeemed").await.len(), 0);
}

fn redemption_withdrawal(request_id: Uuid, booking_id: Uuid, user_id: Uuid) -> Value {
    json!({
        "event_id": Uuid::new_v4(),
        "booking_id": booking_id,
        "user_id": user_id,
        "request_id": request_id,
        "occurred_at": "2030-05-01T12:00:00Z"
    })
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_withdrawal_and_a_cancellation_each_refund_the_redeemed_stars_once_in_either_order() {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    app.earn_stars_from_bookings(&account, 4).await;
    let withdrawn_booking = Uuid::new_v4();
    let withdrawn_request = Uuid::new_v4();
    let cancelled = booking_event_payload(Uuid::new_v4(), account.id, Uuid::new_v4());
    let cancelled_booking: Uuid = cancelled["booking_id"].as_str().unwrap().parse().unwrap();
    let cancelled_request = Uuid::new_v4();
    for (request_id, booking_id) in [
        (withdrawn_request, withdrawn_booking),
        (cancelled_request, cancelled_booking),
    ] {
        let request = redemption_request(request_id, booking_id, account.id, 20);
        let result = app
            .deliver("StarRedemptionRequested", request_id, &request)
            .await;
        assert!(result.is_ok());
    }
    assert_eq!(app.membership(&account).await.0["balance"], 0);

    let withdrawal = redemption_withdrawal(withdrawn_request, withdrawn_booking, account.id);
    let cancellation_id = Uuid::new_v4();
    for _ in 0..2 {
        let result = app
            .deliver("StarRedemptionWithdrawn", Uuid::new_v4(), &withdrawal)
            .await;
        assert!(result.is_ok());
        let result = app
            .deliver("BookingCancelled", cancellation_id, &cancelled)
            .await;
        assert!(result.is_ok());
    }
    let late_withdrawal = redemption_withdrawal(cancelled_request, cancelled_booking, account.id);
    let result = app
        .deliver("StarRedemptionWithdrawn", Uuid::new_v4(), &late_withdrawal)
        .await;
    assert!(result.is_ok());
    let late_cancellation = booking_event_payload(withdrawn_booking, account.id, Uuid::new_v4());
    let result = app
        .deliver("BookingCancelled", Uuid::new_v4(), &late_cancellation)
        .await;
    assert!(result.is_ok());

    let (membership, transactions) = app.membership(&account).await;
    assert_eq!(membership["balance"], 40);
    assert_eq!(membership["qualifying_stars"], 40);
    let refunds: Vec<_> = transactions
        .iter()
        .filter(|(kind, _)| kind == "refunded")
        .collect();
    assert_eq!(refunds.len(), 2);
    assert!(refunds.iter().all(|(_, stars)| *stars == 20));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_request_processed_after_its_withdrawal_deducts_nothing_and_a_foreign_withdrawal_is_refused(
) {
    let app = spawn_app().await;
    let account = app.api.signup().await;
    let stranger = app.api.signup().await;
    app.earn_stars_from_bookings(&account, 2).await;
    let (booking_id, request_id) = (Uuid::new_v4(), Uuid::new_v4());

    let withdrawal = redemption_withdrawal(request_id, booking_id, account.id);
    let result = app
        .deliver("StarRedemptionWithdrawn", Uuid::new_v4(), &withdrawal)
        .await;
    assert!(result.is_ok());
    let request = redemption_request(request_id, booking_id, account.id, 20);
    let result = app
        .deliver("StarRedemptionRequested", request_id, &request)
        .await;
    assert!(result.is_ok());

    assert_eq!(app.membership(&account).await.0["balance"], 20);
    assert_eq!(published_of(&app.db.pool, "StarsRedeemed").await.len(), 0);
    assert_eq!(
        published_of(&app.db.pool, "StarRedemptionRejected")
            .await
            .len(),
        0
    );

    let foreign = redemption_withdrawal(request_id, booking_id, stranger.id);
    let refused = app
        .deliver("StarRedemptionWithdrawn", Uuid::new_v4(), &foreign)
        .await;
    assert!(matches!(refused, Err(HandlerError::Permanent(_))));
}

#[derive(Default)]
struct ScriptedMailer {
    results: Mutex<VecDeque<Result<Delivery, MailError>>>,
    sent: Mutex<Vec<OutgoingEmail>>,
    withdraw_while_sending: Mutex<Option<PgPool>>,
}

impl ScriptedMailer {
    fn then(&self, result: Result<Delivery, MailError>) {
        self.results.lock().unwrap().push_back(result);
    }

    fn sent(&self) -> Vec<OutgoingEmail> {
        self.sent.lock().unwrap().clone()
    }
}

#[async_trait]
impl Mailer for ScriptedMailer {
    async fn send(&self, email: &OutgoingEmail) -> Result<Delivery, MailError> {
        self.sent.lock().unwrap().push(email.clone());
        let pool = self.withdraw_while_sending.lock().unwrap().clone();
        if let Some(pool) = pool {
            sqlx::query("UPDATE email_notifications SET status = 'withdrawn' WHERE id = $1")
                .bind(email.id)
                .execute(&pool)
                .await
                .unwrap();
        }
        self.results
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or(Ok(Delivery::Sent))
    }
}

#[derive(Debug, sqlx::FromRow)]
struct StoredEmail {
    status: String,
    attempts: i32,
    last_error: Option<String>,
    due_in_secs: f64,
    sent: bool,
}

impl TestApp {
    async fn queue_email(&self, user_id: Uuid, attempts: i32, due_in_secs: i64) -> Uuid {
        let id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO email_notifications \
             (id, user_id, ticketed_event_id, kind, source_event_id, payload, attempts, next_attempt_at) \
             VALUES ($1, $2, $3, 'event_rescheduled', $4, $5, $6, now() + make_interval(secs => $7))",
        )
        .bind(id)
        .bind(user_id)
        .bind(Uuid::new_v4())
        .bind(Uuid::new_v4())
        .bind(json!({
            "name": "Gala",
            "venue": "Hall",
            "old_starts_at": "2031-05-01T19:00:00Z",
            "old_ends_at": "2031-05-01T22:00:00Z",
            "new_starts_at": "2031-06-02T20:15:00Z",
            "new_ends_at": "2031-06-02T23:00:00Z",
        }))
        .bind(attempts)
        .bind(due_in_secs as f64)
        .execute(&self.db.pool)
        .await
        .unwrap();
        id
    }

    async fn stored_email(&self, id: Uuid) -> StoredEmail {
        sqlx::query_as(
            "SELECT status, attempts, last_error, \
             EXTRACT(EPOCH FROM next_attempt_at - now())::float8 AS due_in_secs, \
             sent_at IS NOT NULL AS sent \
             FROM email_notifications WHERE id = $1",
        )
        .bind(id)
        .fetch_one(&self.db.pool)
        .await
        .unwrap()
    }

    async fn make_email_due(&self, id: Uuid) {
        sqlx::query("UPDATE email_notifications SET next_attempt_at = now() WHERE id = $1")
            .bind(id)
            .execute(&self.db.pool)
            .await
            .unwrap();
    }

    async fn dispatch(&self) -> usize {
        run_email_dispatch_pass(&self.app.dispatch_emails, &CancellationToken::new()).await
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_failed_send_is_retried_after_a_minute_and_the_email_is_sent_on_the_next_due_pass() {
    let mailer = Arc::new(ScriptedMailer::default());
    let app = spawn_app_with_mailer(mailer.clone()).await;
    let holder = app.api.signup().await;
    let id = app.queue_email(holder.id, 0, 0).await;
    mailer.then(Err(MailError::Transient("smtp_421".into())));

    assert_eq!(app.dispatch().await, 1);
    let after_failure = app.stored_email(id).await;
    assert_eq!(
        (after_failure.status.as_str(), after_failure.attempts),
        ("pending", 1)
    );
    assert_eq!(after_failure.last_error.as_deref(), Some("smtp_421"));
    assert!(
        (50.0..=70.0).contains(&after_failure.due_in_secs),
        "{after_failure:?}"
    );
    assert_eq!(app.dispatch().await, 0);

    app.make_email_due(id).await;
    assert_eq!(app.dispatch().await, 1);
    let sent = app.stored_email(id).await;
    assert_eq!(
        (sent.status.as_str(), sent.attempts, sent.sent),
        ("sent", 2, true)
    );

    let deliveries = mailer.sent();
    assert_eq!(deliveries.len(), 2);
    assert_eq!(deliveries[1].to, holder.email);
    assert_eq!(deliveries[1].subject, "New dates for Gala");
    assert!(deliveries[1]
        .body
        .contains("New dates: 2031-06-02 20:15 UTC to 2031-06-02 23:00 UTC"));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_due_email_at_ten_attempts_is_failed_by_the_claim_while_one_still_sending_or_locked_is_left_alone(
) {
    let mailer = Arc::new(ScriptedMailer::default());
    let app = spawn_app_with_mailer(mailer.clone()).await;
    let holder = app.api.signup().await;
    let exhausted = app.queue_email(holder.id, 10, -20 * 60).await;
    let still_sending = app.queue_email(holder.id, 10, 600).await;
    let refused = app.queue_email(holder.id, 0, 0).await;
    let locked = app.queue_email(holder.id, 0, 0).await;
    mailer.then(Err(MailError::Permanent(
        "550 5.1.1 <someone@example.com> unknown".into(),
    )));
    assert_eq!(
        app.app.dispatch_emails.health().await.unwrap(),
        EmailQueueHealth {
            overdue: 1,
            failed: 0
        }
    );

    let mut rival = app.db.pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM email_notifications WHERE id = $1 FOR UPDATE")
        .bind(locked)
        .execute(&mut *rival)
        .await
        .unwrap();
    assert_eq!(app.dispatch().await, 1);
    rival.rollback().await.unwrap();

    let exhausted = app.stored_email(exhausted).await;
    assert_eq!(
        (exhausted.status.as_str(), exhausted.attempts),
        ("failed", 10)
    );
    assert_eq!(exhausted.last_error.as_deref(), Some("attempts_exhausted"));
    let still_sending = app.stored_email(still_sending).await;
    assert_eq!(
        (still_sending.status.as_str(), still_sending.attempts),
        ("pending", 10)
    );
    let refused = app.stored_email(refused).await;
    assert_eq!((refused.status.as_str(), refused.attempts), ("failed", 1));
    assert_eq!(refused.last_error.as_deref(), Some("permanent_failure"));
    let locked = app.stored_email(locked).await;
    assert_eq!((locked.status.as_str(), locked.attempts), ("pending", 0));
    assert_eq!(mailer.sent().len(), 1);
    assert_eq!(
        app.app.dispatch_emails.health().await.unwrap(),
        EmailQueueHealth {
            overdue: 0,
            failed: 2
        }
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_email_withdrawn_while_it_is_being_sent_stays_withdrawn() {
    let mailer = Arc::new(ScriptedMailer::default());
    let app = spawn_app_with_mailer(mailer.clone()).await;
    *mailer.withdraw_while_sending.lock().unwrap() = Some(app.db.pool.clone());
    let holder = app.api.signup().await;
    let id = app.queue_email(holder.id, 0, 0).await;

    assert_eq!(app.dispatch().await, 1);

    let stored = app.stored_email(id).await;
    assert_eq!((stored.status.as_str(), stored.sent), ("withdrawn", false));
    assert_eq!(mailer.sent().len(), 1);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn without_smtp_host_a_queued_email_is_logged_and_marked_skipped() {
    let app = spawn_app().await;
    let holder = app.api.signup().await;
    let id = app.queue_email(holder.id, 0, 0).await;

    assert_eq!(app.dispatch().await, 1);

    let stored = app.stored_email(id).await;
    assert_eq!(
        (stored.status.as_str(), stored.attempts, stored.sent),
        ("skipped", 1, false)
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn one_pass_keeps_claiming_while_batches_come_back_full() {
    let mailer = Arc::new(ScriptedMailer::default());
    let app = spawn_app_with_dispatch(
        mailer.clone(),
        EmailDispatchSettings {
            batch: 2,
            ..EmailDispatchSettings::default()
        },
    )
    .await;
    let holder = app.api.signup().await;
    let mut ids = Vec::new();
    for _ in 0..5 {
        ids.push(app.queue_email(holder.id, 0, 0).await);
    }

    assert_eq!(app.dispatch().await, 5);

    for id in ids {
        assert_eq!(app.stored_email(id).await.status, "sent");
    }
    assert_eq!(mailer.sent().len(), 5);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_claimant_whose_lease_expired_cannot_overwrite_the_newer_claim() {
    let mailer = Arc::new(ScriptedMailer::default());
    let app = spawn_app_with_mailer(mailer.clone()).await;
    let holder = app.api.signup().await;
    let id = app.queue_email(holder.id, 0, 0).await;
    let stale = app.app.dispatch_emails.claim().await.unwrap().remove(0);
    assert_eq!(stale.attempts, 1);
    sqlx::query(
        "UPDATE email_notifications \
         SET attempts = attempts + 1, next_attempt_at = now() + interval '600 seconds' \
         WHERE id = $1",
    )
    .bind(id)
    .execute(&app.db.pool)
    .await
    .unwrap();

    mailer.then(Err(MailError::Transient("smtp_421".into())));
    mailer.then(Err(MailError::Permanent("smtp_550".into())));
    app.app.dispatch_emails.deliver(&stale).await.unwrap();
    app.app.dispatch_emails.deliver(&stale).await.unwrap();

    let untouched = app.stored_email(id).await;
    assert_eq!(
        (untouched.status.as_str(), untouched.attempts),
        ("pending", 2)
    );
    assert_eq!(untouched.last_error, None);
    assert!(untouched.due_in_secs > 590.0, "{untouched:?}");

    let current = ClaimedEmail {
        attempts: 2,
        ..stale.clone()
    };
    app.app.dispatch_emails.deliver(&current).await.unwrap();
    let sent = app.stored_email(id).await;
    assert_eq!((sent.status.as_str(), sent.sent), ("sent", true));
}

fn event_rescheduled(event_id: Uuid, ticketed_event_id: Uuid) -> Value {
    json!({
        "event_id": event_id,
        "ticketed_event_id": ticketed_event_id,
        "name": "Gala",
        "venue": "Hall",
        "old_starts_at": "2031-05-01T19:00:00Z",
        "old_ends_at": "2031-05-01T22:00:00Z",
        "new_starts_at": "2031-06-02T20:15:00Z",
        "new_ends_at": "2031-06-02T23:00:00Z",
        "rescheduled_at": "2031-04-01T09:00:00Z"
    })
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_reschedule_queues_one_email_per_confirmed_holder_and_a_redelivery_queues_no_more() {
    let app = spawn_app().await;
    let two_bookings = app.api.signup().await;
    let one_booking = app.api.signup().await;
    let cancelled_only = app.api.signup().await;
    let ticketed_event_id = Uuid::new_v4();
    for user_id in [two_bookings.id, two_bookings.id, one_booking.id] {
        app.confirm_booking(user_id, ticketed_event_id).await;
    }
    let booking = app
        .confirm_booking(cancelled_only.id, ticketed_event_id)
        .await;
    let result = app
        .deliver("BookingCancelled", Uuid::new_v4(), &booking)
        .await;
    assert!(result.is_ok());
    let event_id = Uuid::new_v4();
    let rescheduled = event_rescheduled(event_id, ticketed_event_id);

    for _ in 0..2 {
        let result = app.deliver_ticketed("EventRescheduled", &rescheduled).await;
        assert!(result.is_ok());
    }

    let mut queued = app.reschedule_emails().await;
    queued.sort();
    let mut expected =
        [two_bookings.id, one_booking.id].map(|user_id| (event_id, user_id, "pending".to_string()));
    expected.sort();
    assert_eq!(queued, expected);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_newer_reschedule_replaces_the_pending_emails_and_a_cancel_withdraws_them_all() {
    let app = spawn_app().await;
    let holder = app.api.signup().await;
    let ticketed_event_id = Uuid::new_v4();
    app.confirm_booking(holder.id, ticketed_event_id).await;
    let (first, second) = (Uuid::new_v4(), Uuid::new_v4());
    for event_id in [first, second] {
        let rescheduled = event_rescheduled(event_id, ticketed_event_id);
        let result = app.deliver_ticketed("EventRescheduled", &rescheduled).await;
        assert!(result.is_ok());
    }
    let statuses = |emails: Vec<(Uuid, Uuid, String)>| {
        [first, second].map(|source| {
            emails
                .iter()
                .filter(|(event_id, ..)| *event_id == source)
                .map(|(.., status)| status.clone())
                .collect::<Vec<_>>()
        })
    };
    assert_eq!(
        statuses(app.reschedule_emails().await),
        [["withdrawn"], ["pending"]]
    );

    let cancelled = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": ticketed_event_id,
        "reason": "The venue is flooded",
        "cancelled_at": "2031-04-02T09:00:00Z"
    });
    let result = app.deliver_ticketed("EventCancelled", &cancelled).await;
    assert!(result.is_ok());

    assert_eq!(
        statuses(app.reschedule_emails().await),
        [["withdrawn"], ["withdrawn"]]
    );
}
