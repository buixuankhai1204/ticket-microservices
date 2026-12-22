mod common;

use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use booking_service::adapter::http::build_router;
use booking_service::adapter::messaging::kafka::consumer::{
    ApplyDiscountHandler, CancelBookingHandler, EventCancelledHandler, HandlerError,
    HoldBookingHandler, PaymentSucceededHandler, RejectDiscountHandler, SagaHandler,
};
use booking_service::adapter::repository::postgres::PostgresBookingRepository;
use booking_service::app::{App, AppConfig};
use booking_service::domain::{Booking, BookingError, Discount};
use booking_service::platform::port::{
    database_error, BookingRepository, PgTransactor, Transactor, Tx, TxBackend,
};
use booking_service::usecase::ReapPendingBookingsUseCase;
use booking_service::usecase::{
    ApplyDiscountUseCase, CancelBookingUseCase, ConfirmFromPaymentUseCase, HoldBookingUseCase,
    RecordEventClosureUseCase, RejectDiscountUseCase,
};
use common::{
    eventually, install_outbox_tap, jwt_keys, published, published_types, seat_reservation_failed,
    seat_reserved, star_redemption_rejected, stars_redeemed, token_for,
    token_signed_with_the_public_key, token_with, Api, Published, TestDb, TestKeys, JWT_ISSUER,
};
use serde_json::{json, Value};
use sqlx::PgConnection;
use std::sync::atomic::{AtomicBool, Ordering};
use tokio::task::JoinHandle;
use uuid::Uuid;

#[derive(Debug, PartialEq)]
enum Outcome {
    Applied,
    Duplicate,
    Ignored,
    Unparseable,
    Transient(String),
    Permanent(String),
}

struct Service {
    api: Api,
    admin: Uuid,
    db: TestDb,
    app: App,
    hold: HoldBookingHandler,
    cancel: CancelBookingHandler,
    apply: ApplyDiscountHandler,
    reject: RejectDiscountHandler,
    close: EventCancelledHandler,
    paid: PaymentSucceededHandler,
    server: JoinHandle<()>,
}

impl Drop for Service {
    fn drop(&mut self) {
        self.server.abort();
    }
}

async fn service() -> Service {
    service_with(false).await
}

async fn service_with(payments_enabled: bool) -> Service {
    let admin = Uuid::new_v4();
    let db = TestDb::migrated().await;
    install_outbox_tap(&db.pool).await;
    let app = App::new(
        db.pool.clone(),
        AppConfig {
            jwt_public_key: jsonwebtoken::DecodingKey::from_rsa_pem(&jwt_keys().public_pem)
                .unwrap(),
            jwt_issuer: JWT_ISSUER.to_string(),
            kafka_brokers: "unused:9092".to_string(),
            seat_reservation_topic: "unused".to_string(),
            membership_events_topic: "unused".to_string(),
            event_events_topic: "unused".to_string(),
            payment_events_topic: "unused".to_string(),
            consumer_group_suffix: String::new(),
            consumer_max_attempts: 3,
            pending_timeout_secs: 120,
            reaper_interval_secs: 30,
            hold_timeout_secs: 600,
            admin_user_ids: HashSet::from([admin]),
            payments_enabled,
            payment_currency: "VND".to_string(),
        },
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let router = build_router(app.state.clone());
    let server = tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });

    let transactor: Arc<dyn Transactor> = Arc::new(PgTransactor::new(db.pool.clone()));
    let repository: Arc<dyn BookingRepository> = Arc::new(PostgresBookingRepository::new());
    let hold = HoldBookingHandler::new(
        Arc::new(HoldBookingUseCase::new(
            transactor.clone(),
            repository.clone(),
            chrono::TimeDelta::minutes(10),
        )),
        "",
    );
    let cancel = CancelBookingHandler::new(
        Arc::new(CancelBookingUseCase::new(
            transactor.clone(),
            repository.clone(),
        )),
        "",
    );
    let apply = ApplyDiscountHandler::new(
        Arc::new(ApplyDiscountUseCase::new(
            transactor.clone(),
            repository.clone(),
        )),
        "",
    );
    let reject = RejectDiscountHandler::new(
        Arc::new(RejectDiscountUseCase::new(
            transactor.clone(),
            repository.clone(),
        )),
        "",
    );
    let close = EventCancelledHandler::new(
        Arc::new(RecordEventClosureUseCase::new(
            transactor.clone(),
            repository.clone(),
        )),
        "",
    );
    let paid = PaymentSucceededHandler::new(
        Arc::new(ConfirmFromPaymentUseCase::new(transactor, repository)),
        "",
    );
    Service {
        api: Api::new(base),
        admin,
        db,
        app,
        hold,
        cancel,
        apply,
        reject,
        close,
        paid,
        server,
    }
}

async fn run<H: SagaHandler>(handler: &H, payload: &[u8]) -> Outcome {
    let Ok(event) = serde_json::from_slice::<H::Event>(payload) else {
        return Outcome::Unparseable;
    };
    match handler.handle(&event).await {
        Ok(false) => Outcome::Applied,
        Ok(true) => Outcome::Duplicate,
        Err(HandlerError::Transient(message)) => Outcome::Transient(message),
        Err(HandlerError::Permanent(message)) => Outcome::Permanent(message),
    }
}

impl Service {
    async fn deliver(&self, event_type: &str, payload: &[u8]) -> Outcome {
        match event_type {
            "SeatReserved" => run(&self.hold, payload).await,
            "SeatReservationFailed" => run(&self.cancel, payload).await,
            "StarsRedeemed" => run(&self.apply, payload).await,
            "StarRedemptionRejected" => run(&self.reject, payload).await,
            "EventCancelled" => run(&self.close, payload).await,
            "PaymentSucceeded" => run(&self.paid, payload).await,
            _ => Outcome::Ignored,
        }
    }

    async fn deliver_json(&self, event_type: &str, event: &Value) -> Outcome {
        self.deliver(event_type, &serde_json::to_vec(event).unwrap())
            .await
    }

    async fn status_of(&self, token: &str, booking: &Value) -> Value {
        self.api
            .booking(token, booking["id"].as_str().unwrap())
            .await
    }

    async fn cancel_as(&self, token: Option<&str>, booking: &Value) -> (u16, Value) {
        let path = format!("/api/v1/bookings/{}/cancel", id_of(booking));
        self.api
            .send(reqwest::Method::POST, &path, token, None)
            .await
    }

    async fn confirm_as(&self, token: Option<&str>, booking: &Value) -> (u16, Value) {
        let path = format!("/api/v1/bookings/{}/confirm", id_of(booking));
        self.api
            .send(reqwest::Method::POST, &path, token, None)
            .await
    }

    async fn checkout_as(&self, token: Option<&str>, booking: &Value) -> (u16, Value) {
        let path = format!("/api/v1/bookings/{}/checkout", id_of(booking));
        self.api
            .send(reqwest::Method::POST, &path, token, None)
            .await
    }

    async fn discount_as(
        &self,
        method: reqwest::Method,
        token: Option<&str>,
        booking: &Value,
        stars: Option<i64>,
    ) -> (u16, Value) {
        let path = format!("/api/v1/bookings/{}/discount", id_of(booking));
        self.api
            .send(
                method,
                &path,
                token,
                stars.map(|stars| json!({ "stars": stars })),
            )
            .await
    }

    async fn hold_priced(&self, token: &str, total: i64) -> Value {
        let booking = self.api.create_booking_with_seats(token, 1).await;
        let mut reserved = seat_reserved(id_of(&booking), event_of(&booking));
        reserved["total_price_minor"] = json!(total);
        assert_eq!(
            self.deliver_json("SeatReserved", &reserved).await,
            Outcome::Applied
        );
        booking
    }

    async fn ask_for_discount(&self, token: &str, booking: &Value, stars: i64) -> Uuid {
        let (status, _) = self
            .discount_as(reqwest::Method::POST, Some(token), booking, Some(stars))
            .await;
        assert_eq!(status, 202);
        sqlx::query_scalar("SELECT discount_request_id FROM bookings WHERE id = $1")
            .bind(id_of(booking).parse::<Uuid>().unwrap())
            .fetch_one(&self.db.pool)
            .await
            .unwrap()
    }

    async fn reserve_and_confirm(&self, token: &str, booking: &Value) {
        let reserved = seat_reserved(id_of(booking), event_of(booking));
        assert_eq!(
            self.deliver_json("SeatReserved", &reserved).await,
            Outcome::Applied
        );
        assert_eq!(self.confirm_as(Some(token), booking).await.0, 200);
    }

    async fn expire_hold(&self, booking: &Value) {
        let id: Uuid = id_of(booking).parse().unwrap();
        sqlx::query(
            "UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1",
        )
        .bind(id)
        .execute(&self.db.pool)
        .await
        .unwrap();
    }

    async fn reprice(&self, booking: &Value, change: impl FnOnce(&mut Booking)) {
        let transactor = PgTransactor::new(self.db.pool.clone());
        let repository = PostgresBookingRepository::new();
        let mut tx = transactor.begin().await.unwrap();
        let mut stored = repository
            .find_for_update(&mut tx, id_of(booking).parse().unwrap())
            .await
            .unwrap();
        change(&mut stored);
        repository.update_pricing(&mut tx, &stored).await.unwrap();
        tx.commit().await.unwrap();
    }

    async fn backdate(&self, booking: &Value) {
        let id: Uuid = booking["id"].as_str().unwrap().parse().unwrap();
        sqlx::query("UPDATE bookings SET created_at = now() - interval '1 hour' WHERE id = $1")
            .bind(id)
            .execute(&self.db.pool)
            .await
            .unwrap();
    }
}

impl Service {
    async fn admin_get(&self, path: &str) -> (u16, Value) {
        self.api.get(path, Some(&token_for(self.admin))).await
    }

    async fn admin_post(
        &self,
        booking: &Value,
        action: &str,
        token: Option<&str>,
        body: &Value,
    ) -> (u16, Value) {
        let path = format!("/api/v1/admin/bookings/{}/{action}", id_of(booking));
        self.api
            .send(reqwest::Method::POST, &path, token, Some(body.clone()))
            .await
    }

    async fn admin_list(&self, query: &str) -> Vec<String> {
        let (status, body) = self
            .admin_get(&format!("/api/v1/admin/bookings{query}"))
            .await;
        assert_eq!(status, 200, "{query}: {body}");
        body["data"]
            .as_array()
            .unwrap()
            .iter()
            .map(|booking| id_of(booking).to_string())
            .collect()
    }

    async fn book(&self, token: &str, event: Uuid, seat_count: usize) -> Value {
        let seats: Vec<Uuid> = (0..seat_count).map(|_| Uuid::new_v4()).collect();
        let (status, body) = self.api.create_booking(token, event, &seats).await;
        assert_eq!(status, 202, "create booking: {body}");
        body
    }

    async fn reserve_priced(&self, booking: &Value, total: i64) {
        let mut reserved = seat_reserved(id_of(booking), event_of(booking));
        reserved["total_price_minor"] = json!(total);
        assert_eq!(
            self.deliver_json("SeatReserved", &reserved).await,
            Outcome::Applied
        );
    }

    async fn confirm_with_discount(&self, user: Uuid, booking: &Value, total: i64, percent: i64) {
        let token = token_for(user);
        self.reserve_priced(booking, total).await;
        let request_id = self.ask_for_discount(&token, booking, 20).await;
        let (event_type, answer) = if percent > 0 {
            (
                "StarsRedeemed",
                stars_redeemed(id_of(booking), user, request_id, percent),
            )
        } else {
            (
                "StarRedemptionRejected",
                star_redemption_rejected(id_of(booking), user, request_id, "insufficient_stars"),
            )
        };
        assert_eq!(
            self.deliver_json(event_type, &answer).await,
            Outcome::Applied
        );
        assert_eq!(self.confirm_as(Some(&token), booking).await.0, 200);
    }

    async fn record_check_in(&self, booking: &Value) {
        sqlx::query("UPDATE bookings SET checked_in_at = now(), checked_in_by = $2 WHERE id = $1")
            .bind(id_of(booking).parse::<Uuid>().unwrap())
            .bind(self.admin)
            .execute(&self.db.pool)
            .await
            .unwrap();
    }
}

fn id_of(booking: &Value) -> &str {
    booking["id"].as_str().unwrap()
}

fn event_of(booking: &Value) -> Uuid {
    booking["event_id"].as_str().unwrap().parse().unwrap()
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_booking_is_created_pending_readable_only_by_its_owner_and_announced_as_booking_requested(
) {
    let svc = service().await;
    let (alice_id, bob_id) = (Uuid::new_v4(), Uuid::new_v4());
    let (alice, bob) = (token_for(alice_id), token_for(bob_id));
    let (event_id, seats) = (Uuid::new_v4(), vec![Uuid::new_v4(), Uuid::new_v4()]);

    let (status, created) = svc.api.create_booking(&alice, event_id, &seats).await;

    assert_eq!(status, 202);
    assert_eq!(created["status"], "pending");
    assert_eq!(created["user_id"], alice_id.to_string());
    assert_eq!(created["event_id"], event_id.to_string());
    assert_eq!(created["failure_reason"], Value::Null);
    let path = format!("/api/v1/bookings/{}", id_of(&created));
    assert_eq!(svc.api.get(&path, Some(&alice)).await.0, 200);
    assert_eq!(svc.api.get(&path, Some(&bob)).await.0, 404);
    assert_eq!(svc.api.get(&path, None).await.0, 401);
    let events = published(&svc.db.pool).await;
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].event_type, "BookingRequested");
    assert_eq!(events[0].aggregate_type, "booking");
    assert_eq!(events[0].aggregate_id.to_string(), id_of(&created));
    assert_eq!(events[0].payload["booking_id"], created["id"]);
    assert_eq!(events[0].payload["user_id"], alice_id.to_string());
    assert_eq!(events[0].payload["ticketed_event_id"], event_id.to_string());
    assert_eq!(events[0].payload["seat_ids"], json!(seats));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn only_a_token_signed_by_the_user_service_for_a_real_user_is_accepted() {
    let svc = service().await;
    let user = Uuid::new_v4().to_string();
    let rejected = [
        ("no header", None),
        (
            "not a bearer scheme",
            Some("Basic YWxpY2U6c2VjcmV0".to_string()),
        ),
        ("garbage token", Some("Bearer not-a-jwt".to_string())),
        (
            "an HMAC token keyed with the public key",
            Some(format!(
                "Bearer {}",
                token_signed_with_the_public_key(&user, JWT_ISSUER)
            )),
        ),
        (
            "expired token",
            Some(format!(
                "Bearer {}",
                token_with(&user, jwt_keys(), JWT_ISSUER, -3600)
            )),
        ),
        (
            "token signed with another secret",
            Some(format!(
                "Bearer {}",
                token_with(&user, &TestKeys::generate(), JWT_ISSUER, 3600)
            )),
        ),
        (
            "token from another issuer",
            Some(format!(
                "Bearer {}",
                token_with(&user, jwt_keys(), "someone-else", 3600)
            )),
        ),
        (
            "subject that is not a uuid",
            Some(format!(
                "Bearer {}",
                token_with("alice", jwt_keys(), JWT_ISSUER, 3600)
            )),
        ),
    ];
    let http = reqwest::Client::new();

    for (why, header) in rejected {
        let mut request = http.get(format!("{}/api/v1/bookings", svc.api.base));
        if let Some(header) = header {
            request = request.header("Authorization", header);
        }
        let status = request.send().await.unwrap().status().as_u16();
        assert_eq!(status, 401, "{why}");
    }
    assert_eq!(
        svc.api
            .get("/api/v1/bookings", Some(&token_for(Uuid::new_v4())))
            .await
            .0,
        200
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn seat_reserved_holds_and_announces_the_booking_and_only_its_owner_confirms_it_once() {
    let svc = service().await;
    let user = Uuid::new_v4();
    let token = token_for(user);
    let booking = svc.api.create_booking_with_seats(&token, 2).await;
    let reserved = seat_reserved(id_of(&booking), event_of(&booking));
    let (too_early, _) = svc.confirm_as(Some(&token), &booking).await;

    let first = svc.deliver_json("SeatReserved", &reserved).await;
    let held = svc.status_of(&token, &booking).await;
    let again = svc.deliver_json("SeatReserved", &reserved).await;
    let after_hold = published_types(&svc.db.pool).await;
    let (stranger, _) = svc
        .confirm_as(Some(&token_for(Uuid::new_v4())), &booking)
        .await;
    let (anonymous, _) = svc.confirm_as(None, &booking).await;
    let (confirmed, body) = svc.confirm_as(Some(&token), &booking).await;
    let (repeated, _) = svc.confirm_as(Some(&token), &booking).await;

    assert_eq!((first, again), (Outcome::Applied, Outcome::Duplicate));
    assert_eq!(held["status"], "held");
    assert!(held["hold_expires_at"].is_string());
    let remaining = held["hold_seconds_remaining"].as_i64().unwrap();
    assert!((590..=600).contains(&remaining), "{remaining}");
    assert_eq!(after_hold, ["BookingRequested", "BookingHeld"]);
    assert_eq!(
        (too_early, stranger, anonymous, confirmed, repeated),
        (409, 404, 401, 200, 200)
    );
    assert_eq!(body["status"], "confirmed");
    assert_eq!(body["hold_expires_at"], Value::Null);
    let events = published(&svc.db.pool).await;
    assert_eq!(events.len(), 3);
    let announced = &events[1];
    assert_eq!(announced.aggregate_type, "booking");
    assert_eq!(announced.aggregate_id.to_string(), id_of(&booking));
    assert_eq!(announced.payload["booking_id"], booking["id"]);
    assert_eq!(announced.payload["user_id"], user.to_string());
    assert_eq!(announced.payload["ticketed_event_id"], booking["event_id"]);
    assert_eq!(announced.payload["seat_ids"], booking["seat_ids"]);
    let micros = |value: &Value| {
        chrono::DateTime::parse_from_rfc3339(value.as_str().unwrap())
            .unwrap()
            .timestamp_micros()
    };
    let drift = micros(&announced.payload["hold_expires_at"]) - micros(&held["hold_expires_at"]);
    assert!(drift.abs() <= 1, "{drift}");
    assert_eq!(events[2].event_type, "BookingConfirmed");
    assert_eq!(events[2].aggregate_id.to_string(), id_of(&booking));
    assert_eq!(events[2].payload["user_id"], user.to_string());
    assert_eq!(events[2].payload["seat_ids"], booking["seat_ids"]);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_held_booking_reports_the_total_seat_reserved_carried_and_nulls_when_it_carried_none() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let priced = svc.api.create_booking_with_seats(&token, 2).await;
    let unpriced = svc.api.create_booking_with_seats(&token, 1).await;
    let mut with_total = seat_reserved(id_of(&priced), event_of(&priced));
    with_total["total_price_minor"] = json!(12_550);
    let without_total = seat_reserved(id_of(&unpriced), event_of(&unpriced));
    let amounts = |booking: &Value| {
        let field = |name: &str| booking.as_object().unwrap().get(name).cloned();
        (
            field("subtotal_minor"),
            field("total_minor"),
            field("discount"),
        )
    };
    let known = (Some(json!(12_550)), Some(json!(12_550)), Some(Value::Null));
    let unknown = (Some(Value::Null), Some(Value::Null), Some(Value::Null));
    assert_eq!(amounts(&priced), unknown);

    let outcomes = (
        svc.deliver_json("SeatReserved", &with_total).await,
        svc.deliver_json("SeatReserved", &without_total).await,
    );

    assert_eq!(outcomes, (Outcome::Applied, Outcome::Applied));
    assert_eq!(amounts(&svc.status_of(&token, &priced).await), known);
    let held_without = svc.status_of(&token, &unpriced).await;
    assert_eq!(held_without["status"], "held");
    assert_eq!(amounts(&held_without), unknown);
    let (_, page) = svc.api.get("/api/v1/bookings", Some(&token)).await;
    assert_eq!(amounts(&page["data"][0]), unknown);
    assert_eq!(amounts(&page["data"][1]), known);
    let (confirmed, body) = svc.confirm_as(Some(&token), &priced).await;
    assert_eq!((confirmed, amounts(&body)), (200, known));
}

fn payment_succeeded(booking: &Value) -> Value {
    json!({
        "event_id": Uuid::new_v4(),
        "payment_id": Uuid::new_v4(),
        "booking_id": booking["id"],
        "user_id": booking["user_id"],
        "amount_minor": 1_000,
        "currency": "VND",
        "method": "vnpay",
        "occurred_at": "2030-05-01T12:00:00Z",
    })
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_priced_booking_is_confirmed_only_by_a_payment_once_and_a_late_payment_changes_nothing() {
    let svc = service_with(true).await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.hold_priced(&token, 1_000).await;
    let paid = payment_succeeded(&booking);

    let (plain, refusal) = svc.confirm_as(Some(&token), &booking).await;
    let held = svc.status_of(&token, &booking).await;
    let first = svc.deliver_json("PaymentSucceeded", &paid).await;
    let confirmed = svc.status_of(&token, &booking).await;
    let again = svc.deliver_json("PaymentSucceeded", &paid).await;
    let second_payment = svc
        .deliver_json("PaymentSucceeded", &payment_succeeded(&booking))
        .await;
    let (repeat, _) = svc.confirm_as(Some(&token), &booking).await;

    assert_eq!(
        (plain, &refusal["error"]),
        (409, &json!("payment_required"))
    );
    assert_eq!(held["status"], "held");
    assert_eq!(
        (first, again, second_payment),
        (Outcome::Applied, Outcome::Duplicate, Outcome::Applied)
    );
    assert_eq!(confirmed["status"], "confirmed");
    assert_eq!(repeat, 200);
    assert_eq!(
        published_types(&svc.db.pool).await,
        ["BookingRequested", "BookingHeld", "BookingConfirmed"]
    );

    let late = svc.hold_priced(&token, 1_000).await;
    svc.expire_hold(&late).await;
    let outcome = svc
        .deliver_json("PaymentSucceeded", &payment_succeeded(&late))
        .await;
    let still_held = svc.status_of(&token, &late).await;
    let unknown = svc
        .deliver_json(
            "PaymentSucceeded",
            &payment_succeeded(&json!({"id": Uuid::new_v4(), "user_id": Uuid::new_v4()})),
        )
        .await;

    assert_eq!((outcome, unknown), (Outcome::Applied, Outcome::Applied));
    assert_eq!(still_held["status"], "held");
    assert_eq!(still_held["payment_required"], false);
    let (expired_confirm, expired_body) = svc.confirm_as(Some(&token), &late).await;
    assert_eq!(expired_confirm, 409);
    assert_ne!(expired_body["error"], "payment_required");
    assert_eq!(published_types(&svc.db.pool).await.len(), 5);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_pending_discount_blocks_confirming_and_an_applied_one_shows_until_cancellation() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    let mut reserved = seat_reserved(id_of(&booking), event_of(&booking));
    reserved["total_price_minor"] = json!(999);
    assert_eq!(
        svc.deliver_json("SeatReserved", &reserved).await,
        Outcome::Applied
    );
    let discount = Discount::request(10).unwrap();
    let request_id = discount.request_id;
    svc.reprice(&booking, |stored| {
        stored
            .request_discount(discount, chrono::Utc::now())
            .unwrap();
    })
    .await;

    let (blocked, refusal) = svc.confirm_as(Some(&token), &booking).await;
    let waiting = svc.status_of(&token, &booking).await;
    svc.reprice(&booking, |stored| {
        assert!(stored.apply_discount(request_id, 5).unwrap());
    })
    .await;
    let (confirmed, applied) = svc.confirm_as(Some(&token), &booking).await;
    let (_, cancelled) = svc.cancel_as(Some(&token), &booking).await;

    assert_eq!(
        (blocked, &refusal["error"]),
        (409, &json!("discount pending"))
    );
    assert_eq!(waiting["status"], "held");
    assert_eq!(waiting["discount"]["status"], "pending");
    assert_eq!(waiting["total_minor"], 999);
    assert_eq!(confirmed, 200);
    assert_eq!(applied["total_minor"], 950);
    assert_eq!(applied["discount"]["status"], "applied");
    assert_eq!(applied["discount"]["discount_minor"], 49);
    assert_eq!(cancelled["total_minor"], 999);
    assert_eq!(cancelled["discount"], Value::Null);
    assert_eq!(
        published_types(&svc.db.pool).await,
        [
            "BookingRequested",
            "BookingHeld",
            "BookingConfirmed",
            "BookingCancelled"
        ]
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_answer_to_the_pending_request_prices_the_booking_and_every_other_answer_changes_nothing(
) {
    let svc = service().await;
    let user = Uuid::new_v4();
    let token = token_for(user);
    let booking = svc.hold_priced(&token, 999).await;
    let id = id_of(&booking);
    let request_id = svc.ask_for_discount(&token, &booking, 20).await;
    let waiting = svc.status_of(&token, &booking).await;

    let wrong_owner = svc
        .deliver_json(
            "StarsRedeemed",
            &stars_redeemed(id, Uuid::new_v4(), request_id, 5),
        )
        .await;
    let too_big = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, request_id, 150))
        .await;
    let negative = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, request_id, -1))
        .await;
    let overflowing = svc
        .deliver_json(
            "StarsRedeemed",
            &stars_redeemed(id, user, request_id, 5_000_000_000),
        )
        .await;
    let other_request = svc
        .deliver_json(
            "StarsRedeemed",
            &stars_redeemed(id, user, Uuid::new_v4(), 5),
        )
        .await;
    let unknown_booking = svc
        .deliver_json(
            "StarsRedeemed",
            &stars_redeemed(&Uuid::new_v4().to_string(), user, request_id, 5),
        )
        .await;
    let untouched = svc.status_of(&token, &booking).await;

    let matching = stars_redeemed(id, user, request_id, 5);
    let applied_now = svc.deliver_json("StarsRedeemed", &matching).await;
    let redelivered = svc.deliver_json("StarsRedeemed", &matching).await;
    let late_rejection = svc
        .deliver_json(
            "StarRedemptionRejected",
            &star_redemption_rejected(id, user, request_id, "booking_closed"),
        )
        .await;
    let applied = svc.status_of(&token, &booking).await;
    let (confirmed, _) = svc.confirm_as(Some(&token), &booking).await;
    let after_confirm = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, request_id, 100))
        .await;

    assert_eq!(waiting["discount"]["status"], "pending");
    assert_eq!(
        [&wrong_owner, &too_big, &negative, &overflowing],
        [
            &Outcome::Permanent("the answer names another user than the booking owner".to_string()),
            &Outcome::Permanent("discount percent 150 is outside 0 to 100".to_string()),
            &Outcome::Permanent("discount percent -1 is outside 0 to 100".to_string()),
            &Outcome::Permanent("discount percent 5000000000 is outside 0 to 100".to_string()),
        ]
    );
    assert_eq!(
        unknown_booking,
        Outcome::Permanent("booking not found".to_string())
    );
    assert_eq!(other_request, Outcome::Applied);
    assert_eq!(untouched, waiting);
    assert_eq!(
        (applied_now, redelivered, late_rejection),
        (Outcome::Applied, Outcome::Duplicate, Outcome::Applied)
    );
    assert_eq!(applied["discount"]["status"], "applied");
    assert_eq!(applied["discount"]["percent"], 5);
    assert_eq!(applied["discount"]["discount_minor"], 49);
    assert_eq!(applied["discount"]["reason"], Value::Null);
    assert_eq!(applied["subtotal_minor"], 999);
    assert_eq!(applied["total_minor"], 950);
    assert_eq!((confirmed, after_confirm), (200, Outcome::Applied));
    assert_eq!(svc.status_of(&token, &booking).await["total_minor"], 950);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_rejection_keeps_the_full_price_and_lets_the_owner_ask_again_but_an_answer_after_withdrawal_or_expiry_is_ignored(
) {
    let svc = service().await;
    let user = Uuid::new_v4();
    let token = token_for(user);
    let booking = svc.hold_priced(&token, 999).await;
    let id = id_of(&booking);
    let first = svc.ask_for_discount(&token, &booking, 20).await;

    let wrong_owner = svc
        .deliver_json(
            "StarRedemptionRejected",
            &star_redemption_rejected(id, Uuid::new_v4(), first, "tier_limit"),
        )
        .await;
    let still_pending = svc.status_of(&token, &booking).await;
    let free_text = svc
        .deliver_json(
            "StarRedemptionRejected",
            &star_redemption_rejected(id, user, first, "the user is rude"),
        )
        .await;
    let rejected_now = svc
        .deliver_json(
            "StarRedemptionRejected",
            &star_redemption_rejected(id, user, first, "insufficient_stars"),
        )
        .await;
    let rejected = svc.status_of(&token, &booking).await;
    let second = svc.ask_for_discount(&token, &booking, 10).await;
    let late_first = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, first, 5))
        .await;
    let (withdrawn, _) = svc
        .discount_as(reqwest::Method::DELETE, Some(&token), &booking, None)
        .await;
    let after_withdrawal = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, second, 5))
        .await;
    let withdrawn_view = svc.status_of(&token, &booking).await;
    let third = svc.ask_for_discount(&token, &booking, 10).await;
    svc.expire_hold(&booking).await;
    let reaped = svc.app.reaper.reap_tick().await.reaped;
    let after_expiry = svc
        .deliver_json("StarsRedeemed", &stars_redeemed(id, user, third, 5))
        .await;
    let expired = svc.status_of(&token, &booking).await;

    assert_eq!(
        wrong_owner,
        Outcome::Permanent("the answer names another user than the booking owner".to_string())
    );
    assert_eq!(still_pending["discount"]["status"], "pending");
    assert_eq!(free_text, Outcome::Unparseable);
    assert_eq!(rejected_now, Outcome::Applied);
    assert_eq!(rejected["status"], "held");
    assert_eq!(rejected["discount"]["status"], "rejected");
    assert_eq!(rejected["discount"]["reason"], "insufficient_stars");
    assert_eq!(rejected["total_minor"], 999);
    assert_ne!(first, second);
    assert_eq!(late_first, Outcome::Applied);
    assert_eq!(withdrawn, 200);
    assert_eq!(after_withdrawal, Outcome::Applied);
    assert_eq!(withdrawn_view["discount"], Value::Null);
    assert_eq!(withdrawn_view["total_minor"], 999);
    assert_eq!((reaped, after_expiry), (1, Outcome::Applied));
    assert_eq!(expired["status"], "cancelled");
    assert_eq!(expired["discount"], Value::Null);
    assert_eq!(expired["total_minor"], 999);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_owner_requests_a_discount_once_and_withdrawing_it_announces_the_withdrawal_once() {
    use reqwest::Method;

    let svc = service().await;
    let user = Uuid::new_v4();
    let token = token_for(user);
    let booking = svc.hold_priced(&token, 1_000).await;
    let unpriced = svc.api.create_booking_with_seats(&token, 1).await;
    let id: Uuid = id_of(&booking).parse().unwrap();
    let stranger = token_for(Uuid::new_v4());

    let too_few = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(0))
        .await;
    let too_many = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(1_001))
        .await;
    let not_theirs = svc
        .discount_as(Method::POST, Some(&stranger), &booking, Some(10))
        .await;
    let not_held = svc
        .discount_as(Method::POST, Some(&token), &unpriced, Some(10))
        .await;
    let anonymous = svc
        .discount_as(Method::POST, None, &booking, Some(10))
        .await;
    let nothing_written = published_types(&svc.db.pool).await;

    let (accepted, pending) = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(20))
        .await;
    let repeated = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(20))
        .await;
    let (confirm_status, confirm_body) = svc.confirm_as(Some(&token), &booking).await;
    let requested = published(&svc.db.pool).await;
    let request_id: Uuid =
        sqlx::query_scalar("SELECT discount_request_id FROM bookings WHERE id = $1")
            .bind(id)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();

    let (withdrawn_status, withdrawn) = svc
        .discount_as(Method::DELETE, Some(&token), &booking, None)
        .await;
    let again = svc
        .discount_as(Method::DELETE, Some(&token), &booking, None)
        .await;
    let renewed = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(30))
        .await;
    let events = published(&svc.db.pool).await;

    assert_eq!(
        [too_few.0, too_many.0, not_theirs.0, not_held.0, anonymous.0],
        [400, 400, 404, 409, 401]
    );
    assert_eq!(too_few.1["error"], "invalid stars");
    assert_eq!(not_held.1["error"], "booking is not held");
    assert_eq!(
        nothing_written,
        ["BookingRequested", "BookingHeld", "BookingRequested"]
    );
    assert_eq!(accepted, 202);
    assert_eq!(pending["discount"]["status"], "pending");
    assert_eq!(pending["discount"]["stars"], 20);
    assert_eq!(pending["total_minor"], 1_000);
    assert_eq!(
        (repeated.0, &repeated.1["error"]),
        (409, &json!("discount pending"))
    );
    assert_eq!(
        (confirm_status, &confirm_body["error"]),
        (409, &json!("discount pending"))
    );
    let sent = &requested[requested.len() - 1];
    assert_eq!(sent.event_type, "StarRedemptionRequested");
    assert_eq!(sent.aggregate_type, "booking");
    assert_eq!(sent.aggregate_id, id);
    assert_eq!(sent.id, request_id);
    assert_eq!(
        sent.payload,
        json!({
            "event_id": request_id,
            "booking_id": id,
            "user_id": user,
            "ticketed_event_id": booking["event_id"],
            "stars": 20,
            "occurred_at": sent.payload["occurred_at"],
        })
    );
    assert!(sent.payload["occurred_at"].is_string());
    assert_eq!(withdrawn_status, 200);
    assert_eq!(withdrawn["discount"], Value::Null);
    assert_eq!(withdrawn["status"], "held");
    assert_eq!(again.0, 200);
    assert_eq!(renewed.0, 202);
    let types: Vec<&str> = events.iter().map(|e| e.event_type.as_str()).collect();
    assert_eq!(
        types,
        [
            "BookingRequested",
            "BookingHeld",
            "BookingRequested",
            "StarRedemptionRequested",
            "StarRedemptionWithdrawn",
            "StarRedemptionRequested"
        ]
    );
    let withdrawal = &events[4];
    assert_eq!(withdrawal.aggregate_id, id);
    assert_ne!(withdrawal.id, request_id);
    assert_eq!(
        withdrawal.payload,
        json!({
            "event_id": withdrawal.id,
            "booking_id": id,
            "user_id": user,
            "request_id": request_id,
            "occurred_at": withdrawal.payload["occurred_at"],
        })
    );
    assert_ne!(events[5].id, request_id);
    assert_eq!(events[5].payload["stars"], 30);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn withdrawing_another_users_or_a_not_held_bookings_discount_is_refused_and_writes_nothing() {
    use reqwest::Method;

    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.hold_priced(&token, 1_000).await;
    let (accepted, _) = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(20))
        .await;
    assert_eq!(accepted, 202);
    let before = published_types(&svc.db.pool).await;

    let not_theirs = svc
        .discount_as(
            Method::DELETE,
            Some(&token_for(Uuid::new_v4())),
            &booking,
            None,
        )
        .await;
    let anonymous = svc.discount_as(Method::DELETE, None, &booking, None).await;
    let after_stranger = svc.status_of(&token, &booking).await;
    let (cancelled, _) = svc.cancel_as(Some(&token), &booking).await;
    let events_before_refusal = published_types(&svc.db.pool).await;
    let not_held = svc
        .discount_as(Method::DELETE, Some(&token), &booking, None)
        .await;

    assert_eq!((not_theirs.0, anonymous.0), (404, 401));
    assert_eq!(after_stranger["discount"]["status"], "pending");
    assert_eq!(cancelled, 200);
    assert_eq!(
        (not_held.0, &not_held.1["error"]),
        (409, &json!("booking is not held"))
    );
    assert_eq!(published_types(&svc.db.pool).await, events_before_refusal);
    assert_eq!(
        before,
        ["BookingRequested", "BookingHeld", "StarRedemptionRequested"]
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_expired_hold_cannot_be_confirmed_and_the_reaper_releases_it() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    svc.deliver_json(
        "SeatReserved",
        &seat_reserved(id_of(&booking), event_of(&booking)),
    )
    .await;
    assert_eq!(svc.app.reaper.reap_tick().await.reaped, 0);
    svc.expire_hold(&booking).await;

    let (refused, _) = svc.confirm_as(Some(&token), &booking).await;
    let reaped = svc.app.reaper.reap_tick().await.reaped;

    assert_eq!((refused, reaped), (409, 1));
    let cancelled = svc.status_of(&token, &booking).await;
    assert_eq!(cancelled["status"], "cancelled");
    assert_eq!(cancelled["failure_reason"], "hold_expired");
    let events = published(&svc.db.pool).await;
    assert_eq!(events.len(), 3);
    assert_eq!(events[2].event_type, "BookingCancelled");
    assert_eq!(events[2].payload["reason"], "hold_expired");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn seat_reservation_failed_cancels_the_booking_with_its_reason_and_announces_booking_cancelled(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    let failed = seat_reservation_failed(id_of(&booking), event_of(&booking), "seat_unavailable");

    let outcome = svc.deliver_json("SeatReservationFailed", &failed).await;

    assert_eq!(outcome, Outcome::Applied);
    let cancelled = svc.status_of(&token, &booking).await;
    assert_eq!(cancelled["status"], "cancelled");
    assert_eq!(cancelled["failure_reason"], "seat_unavailable");
    let events = published(&svc.db.pool).await;
    assert_eq!(events.len(), 2);
    assert_eq!(events[1].event_type, "BookingCancelled");
    assert_eq!(events[1].payload["booking_id"], booking["id"]);
    assert_eq!(events[1].payload["reason"], "seat_unavailable");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_late_outcome_never_overturns_a_booking_that_already_reached_a_terminal_state() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let cancelled = svc.api.create_booking_with_seats(&token, 1).await;
    let confirmed = svc.api.create_booking_with_seats(&token, 1).await;
    svc.deliver_json(
        "SeatReservationFailed",
        &seat_reservation_failed(id_of(&cancelled), event_of(&cancelled), "seat_unavailable"),
    )
    .await;
    svc.reserve_and_confirm(&token, &confirmed).await;
    let before = published_types(&svc.db.pool).await;

    let late_reserved = svc
        .deliver_json(
            "SeatReserved",
            &seat_reserved(id_of(&cancelled), event_of(&cancelled)),
        )
        .await;
    let late_failed = svc
        .deliver_json(
            "SeatReservationFailed",
            &seat_reservation_failed(id_of(&confirmed), event_of(&confirmed), "seat_unavailable"),
        )
        .await;

    assert_eq!(late_reserved, Outcome::Applied);
    assert_eq!(late_failed, Outcome::Applied);
    assert_eq!(
        svc.status_of(&token, &cancelled).await["status"],
        "cancelled"
    );
    assert_eq!(
        svc.status_of(&token, &confirmed).await["status"],
        "confirmed"
    );
    assert_eq!(published_types(&svc.db.pool).await, before);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn messages_the_service_cannot_use_never_touch_a_booking() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    let unknown_booking = seat_reserved(&Uuid::new_v4().to_string(), event_of(&booking));
    let mut without_booking_id = seat_reserved(id_of(&booking), event_of(&booking));
    without_booking_id
        .as_object_mut()
        .unwrap()
        .remove("booking_id");

    let ignored = svc
        .deliver_json(
            "BookingRequested",
            &seat_reserved(id_of(&booking), event_of(&booking)),
        )
        .await;
    let not_json = svc.deliver("SeatReserved", b"{{ nope").await;
    let empty = svc.deliver("SeatReserved", b"").await;
    let missing_field = svc.deliver_json("SeatReserved", &without_booking_id).await;
    let unknown = svc.deliver_json("SeatReserved", &unknown_booking).await;

    assert_eq!(ignored, Outcome::Ignored);
    assert_eq!(not_json, Outcome::Unparseable);
    assert_eq!(empty, Outcome::Unparseable);
    assert_eq!(missing_field, Outcome::Unparseable);
    assert_eq!(unknown, Outcome::Permanent("booking not found".to_string()));
    assert_eq!(svc.status_of(&token, &booking).await["status"], "pending");
    assert_eq!(published_types(&svc.db.pool).await, ["BookingRequested"]);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn when_the_database_is_gone_events_fail_as_transient_and_readiness_reports_it() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    assert_eq!(svc.api.get("/healthz", None).await.0, 200);
    assert_eq!(svc.api.get("/readyz", None).await.0, 200);

    svc.db.pool.close().await;

    let outcome = svc
        .deliver_json(
            "SeatReserved",
            &seat_reserved(id_of(&booking), event_of(&booking)),
        )
        .await;
    assert!(matches!(outcome, Outcome::Transient(_)), "{outcome:?}");
    assert_eq!(svc.api.get("/readyz", None).await.0, 503);
    assert_eq!(svc.api.get("/healthz", None).await.0, 200);
    let (status, body) = svc.api.get("/api/v1/bookings", Some(&token)).await;
    assert_eq!(
        (status, body),
        (500, json!({ "error": "internal server error" }))
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_reaper_cancels_only_stale_pending_bookings_once_and_announces_the_timeout() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let stale = svc.api.create_booking_with_seats(&token, 1).await;
    let fresh = svc.api.create_booking_with_seats(&token, 1).await;
    let confirmed = svc.api.create_booking_with_seats(&token, 1).await;
    svc.reserve_and_confirm(&token, &confirmed).await;
    svc.backdate(&stale).await;
    svc.backdate(&confirmed).await;

    let first_tick = svc.app.reaper.reap_tick().await.reaped;
    let second_tick = svc.app.reaper.reap_tick().await.reaped;

    assert_eq!((first_tick, second_tick), (1, 0));
    let reaped = svc.status_of(&token, &stale).await;
    assert_eq!(reaped["status"], "cancelled");
    assert_eq!(reaped["failure_reason"], "reservation_timeout");
    assert_eq!(svc.status_of(&token, &fresh).await["status"], "pending");
    assert_eq!(
        svc.status_of(&token, &confirmed).await["status"],
        "confirmed"
    );
    let cancellations: Vec<_> = published(&svc.db.pool)
        .await
        .into_iter()
        .filter(|event| event.event_type == "BookingCancelled")
        .collect();
    assert_eq!(cancellations.len(), 1);
    assert_eq!(cancellations[0].payload["booking_id"], stale["id"]);
    assert_eq!(cancellations[0].payload["reason"], "reservation_timeout");
    let late = svc
        .deliver_json(
            "SeatReserved",
            &seat_reserved(id_of(&stale), event_of(&stale)),
        )
        .await;
    assert_eq!(late, Outcome::Applied);
    assert_eq!(svc.status_of(&token, &stale).await["status"], "cancelled");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn concurrent_requests_never_give_one_user_more_than_ten_seats_until_one_is_cancelled() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let seats = || (0..4).map(|_| Uuid::new_v4()).collect::<Vec<_>>();
    let (first, second, third, fourth) = (seats(), seats(), seats(), seats());

    let answers = tokio::join!(
        svc.api.create_booking(&token, event, &first),
        svc.api.create_booking(&token, event, &second),
        svc.api.create_booking(&token, event, &third),
        svc.api.create_booking(&token, event, &fourth),
    );

    let answers = [answers.0, answers.1, answers.2, answers.3];
    let mut statuses: Vec<u16> = answers.iter().map(|(status, _)| *status).collect();
    statuses.sort_unstable();
    assert_eq!(statuses, [202, 202, 409, 409]);
    let (elsewhere, _) = svc
        .api
        .create_booking(&token, Uuid::new_v4(), &seats())
        .await;
    let (neighbour, _) = svc
        .api
        .create_booking(&token_for(Uuid::new_v4()), event, &seats())
        .await;
    assert_eq!((elsewhere, neighbour), (202, 202));

    let accepted = answers.iter().find(|(status, _)| *status == 202).unwrap();
    let (cancelled, _) = svc.cancel_as(Some(&token), &accepted.1).await;
    let (again, _) = svc.api.create_booking(&token, event, &seats()).await;
    assert_eq!((cancelled, again), (200, 202));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn only_the_owner_cancels_a_confirmed_booking_and_it_is_announced_once() {
    let svc = service().await;
    let owner = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&owner, 2).await;
    svc.reserve_and_confirm(&owner, &booking).await;

    let (stranger, _) = svc
        .cancel_as(Some(&token_for(Uuid::new_v4())), &booking)
        .await;
    let (anonymous, _) = svc.cancel_as(None, &booking).await;
    let (first, cancelled) = svc.cancel_as(Some(&owner), &booking).await;
    let (second, _) = svc.cancel_as(Some(&owner), &booking).await;
    let late = seat_reserved(id_of(&booking), event_of(&booking));
    let late = svc.deliver_json("SeatReserved", &late).await;

    assert_eq!((stranger, anonymous, first, second), (404, 401, 200, 200));
    assert_eq!(cancelled["status"], "cancelled");
    assert_eq!(cancelled["failure_reason"], "user_cancelled");
    assert_eq!(late, Outcome::Applied);
    assert_eq!(svc.status_of(&owner, &booking).await["status"], "cancelled");
    assert_eq!(
        published_types(&svc.db.pool).await,
        [
            "BookingRequested",
            "BookingHeld",
            "BookingConfirmed",
            "BookingCancelled"
        ]
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_admin_lists_every_users_bookings_newest_first_and_narrows_them_by_each_filter() {
    let svc = service().await;
    let (alice, bob) = (token_for(Uuid::new_v4()), token_for(Uuid::new_v4()));
    let (concert, play) = (Uuid::new_v4(), Uuid::new_v4());
    let alice_concert = svc.book(&alice, concert, 1).await;
    let bob_concert = svc.book(&bob, concert, 2).await;
    svc.reserve_and_confirm(&bob, &bob_concert).await;
    svc.record_check_in(&bob_concert).await;
    let bob_play = svc.book(&bob, play, 1).await;
    let alice_play = svc.book(&alice, play, 1).await;
    assert_eq!(svc.cancel_as(Some(&alice), &alice_play).await.0, 200);
    let [ac, bc, bp, ap] = [&alice_concert, &bob_concert, &bob_play, &alice_play].map(id_of);
    let bob_id = bob_concert["user_id"].as_str().unwrap();
    let alice_id = alice_play["user_id"].as_str().unwrap();

    assert_eq!(svc.admin_list("").await, [ap, bp, bc, ac]);
    assert_eq!(
        svc.admin_list(&format!("?event_id={concert}")).await,
        [bc, ac]
    );
    assert_eq!(
        svc.admin_list(&format!("?user_id={bob_id}")).await,
        [bp, bc]
    );
    assert_eq!(svc.admin_list("?status=cancelled").await, [ap]);
    assert_eq!(svc.admin_list("?checked_in=true").await, [bc]);
    assert_eq!(svc.admin_list("?checked_in=false").await, [ap, bp, ac]);
    assert_eq!(
        svc.admin_list(&format!(
            "?event_id={play}&user_id={alice_id}&status=cancelled&checked_in=false"
        ))
        .await,
        [ap]
    );
    assert!(svc
        .admin_list(&format!("?event_id={concert}&status=cancelled"))
        .await
        .is_empty());

    let (_, page) = svc
        .admin_get("/api/v1/admin/bookings?limit=2&offset=1")
        .await;
    assert_eq!(
        page["pagination"],
        json!({ "limit": 2, "offset": 1, "total": 4, "has_more": true })
    );
    assert_eq!(page["data"][0]["id"], json!(bp));
    assert_eq!(page["data"][1]["user_id"], json!(bob_id));
    assert_eq!(page["data"][1]["status"], "confirmed");
    assert_eq!(page["data"][1]["checked_in_by"], json!(svc.admin));
    assert!(page["data"][1]["checked_in_at"].is_string());

    for bad in [
        "?status=bogus",
        "?event_id=not-a-uuid",
        "?checked_in=maybe",
        "?limit=0",
        "?offset=-1",
    ] {
        let (status, body) = svc.admin_get(&format!("/api/v1/admin/bookings{bad}")).await;
        assert_eq!(status, 400, "{bad}: {body}");
        assert!(body["error"].is_string(), "{bad}: {body}");
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_admin_reads_another_users_booking_with_its_cancel_and_check_in_details() {
    let svc = service().await;
    let buyer = Uuid::new_v4();
    let token = token_for(buyer);
    let booking = svc.book(&token, Uuid::new_v4(), 2).await;
    svc.confirm_with_discount(buyer, &booking, 1_000, 10).await;
    svc.record_check_in(&booking).await;
    let path = format!("/api/v1/admin/bookings/{}", id_of(&booking));

    let (status, read) = svc.admin_get(&path).await;
    let (missing, _) = svc
        .admin_get(&format!("/api/v1/admin/bookings/{}", Uuid::new_v4()))
        .await;
    let (malformed, malformed_body) = svc.admin_get("/api/v1/admin/bookings/not-a-uuid").await;
    assert_eq!(svc.cancel_as(Some(&token), &booking).await.0, 200);
    sqlx::query("UPDATE bookings SET cancelled_by = $2, cancel_note = $3 WHERE id = $1")
        .bind(id_of(&booking).parse::<Uuid>().unwrap())
        .bind(svc.admin)
        .bind("customer called")
        .execute(&svc.db.pool)
        .await
        .unwrap();
    let (_, cancelled) = svc.admin_get(&path).await;

    assert_eq!((status, missing, malformed), (200, 404, 400));
    assert!(malformed_body["error"].is_string(), "{malformed_body}");
    assert_eq!(read["user_id"], json!(buyer));
    assert_eq!(read["status"], "confirmed");
    assert_eq!(read["seat_ids"].as_array().unwrap().len(), 2);
    assert_eq!(
        (&read["subtotal_minor"], &read["total_minor"]),
        (&json!(1_000), &json!(900))
    );
    assert_eq!(read["discount"]["discount_minor"], 100);
    assert_eq!(read["checked_in_by"], json!(svc.admin));
    assert!(read["checked_in_at"].is_string());
    assert_eq!(read["cancelled_by"], Value::Null);
    assert_eq!(cancelled["status"], "cancelled");
    assert_eq!(cancelled["failure_reason"], "user_cancelled");
    assert_eq!(cancelled["cancelled_by"], json!(svc.admin));
    assert_eq!(cancelled["cancel_note"], "customer called");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_event_summary_counts_every_status_and_values_confirmed_bookings_net_of_applied_discounts(
) {
    let svc = service().await;
    let (event, other_event) = (Uuid::new_v4(), Uuid::new_v4());
    let buyer = Uuid::new_v4();
    let token = token_for(buyer);

    let discounted = svc.book(&token, event, 2).await;
    svc.confirm_with_discount(buyer, &discounted, 1_000, 10)
        .await;
    svc.record_check_in(&discounted).await;
    let rejected = svc.book(&token, event, 1).await;
    svc.confirm_with_discount(buyer, &rejected, 500, 0).await;
    let unpriced = svc.book(&token, event, 3).await;
    svc.reserve_and_confirm(&token, &unpriced).await;
    let held = svc.book(&token, event, 1).await;
    svc.reserve_priced(&held, 700).await;
    svc.book(&token_for(Uuid::new_v4()), event, 1).await;
    let cancelled = svc.book(&token, event, 1).await;
    svc.confirm_with_discount(buyer, &cancelled, 900, 10).await;
    svc.record_check_in(&cancelled).await;
    assert_eq!(svc.cancel_as(Some(&token), &cancelled).await.0, 200);
    let elsewhere = svc.book(&token, other_event, 4).await;
    svc.confirm_with_discount(buyer, &elsewhere, 5_000, 10)
        .await;
    svc.record_check_in(&elsewhere).await;

    let (status, summary) = svc
        .admin_get(&format!("/api/v1/admin/bookings/summary?event_id={event}"))
        .await;
    let (_, empty) = svc
        .admin_get(&format!(
            "/api/v1/admin/bookings/summary?event_id={}",
            Uuid::new_v4()
        ))
        .await;
    let (no_event, refusal) = svc.admin_get("/api/v1/admin/bookings/summary").await;

    assert_eq!(status, 200);
    assert_eq!(
        summary,
        json!({
            "by_status": { "pending": 1, "held": 1, "confirmed": 3, "cancelled": 1 },
            "confirmed_seats": 6,
            "ticket_value_minor": 1_500,
            "discount_minor": 100,
            "net_minor": 1_400,
            "checked_in_bookings": 1,
            "checked_in_seats": 2,
            "open_bookings": 5
        })
    );
    assert_eq!(
        (
            &empty["open_bookings"],
            &empty["by_status"]["confirmed"],
            &empty["net_minor"]
        ),
        (&json!(0), &json!(0), &json!(0))
    );
    assert_eq!(no_event, 400);
    assert!(refusal["error"].is_string(), "{refusal}");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn every_admin_booking_route_refuses_a_missing_or_forged_token_and_a_buyer_before_reading_the_database(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.book(&token, Uuid::new_v4(), 1).await;
    let paths = [
        "/api/v1/admin/bookings".to_string(),
        format!(
            "/api/v1/admin/bookings/summary?event_id={}",
            event_of(&booking)
        ),
        format!("/api/v1/admin/bookings/{}", id_of(&booking)),
    ];
    let admin = svc.admin.to_string();
    let forged = token_signed_with_the_public_key(&admin, JWT_ISSUER);
    let expired = token_with(&admin, jwt_keys(), JWT_ISSUER, -3600);

    let mut answers = Vec::new();
    for path in &paths {
        answers.push((
            svc.api.get(path, None).await.0,
            svc.api.get(path, Some(&forged)).await.0,
            svc.api.get(path, Some(&expired)).await.0,
            svc.api.get(path, Some(&token)).await,
            svc.admin_get(path).await.0,
        ));
    }
    svc.db.pool.close().await;
    let mut without_database = Vec::new();
    for path in &paths {
        without_database.push((
            svc.api.get(path, Some(&token)).await.0,
            svc.admin_get(path).await.0,
        ));
    }

    for (path, (none, forged, expired, buyer, admin)) in paths.iter().zip(answers) {
        assert_eq!(
            (none, forged, expired, admin),
            (401, 401, 401, 200),
            "{path}"
        );
        assert_eq!(
            buyer,
            (403, json!({ "error": "admin access required" })),
            "{path}"
        );
    }
    assert_eq!(without_database, [(403, 500); 3]);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_admin_cancels_a_customers_booking_once_with_a_note_and_it_is_announced() {
    let svc = service().await;
    let (buyer, admin) = (token_for(Uuid::new_v4()), token_for(svc.admin));
    let booking = svc.book(&buyer, Uuid::new_v4(), 2).await;
    svc.reserve_and_confirm(&buyer, &booking).await;
    let note = json!({ "note": "asked by phone" });

    let (anonymous, _) = svc.admin_post(&booking, "cancel", None, &note).await;
    let (not_admin, _) = svc
        .admin_post(&booking, "cancel", Some(&buyer), &note)
        .await;
    for bad in [json!({ "note": " " }), json!({})] {
        let (status, body) = svc.admin_post(&booking, "cancel", Some(&admin), &bad).await;
        assert_eq!(status, 400, "{bad}: {body}");
    }
    let untouched = svc.status_of(&buyer, &booking).await;
    let (first, cancelled) = svc
        .admin_post(&booking, "cancel", Some(&admin), &note)
        .await;
    let (again, _) = svc
        .admin_post(&booking, "cancel", Some(&admin), &note)
        .await;
    let unknown = json!({ "id": Uuid::new_v4() });
    let (missing, _) = svc
        .admin_post(&unknown, "cancel", Some(&admin), &note)
        .await;

    assert_eq!((anonymous, not_admin), (401, 403));
    assert_eq!(untouched["status"], "confirmed");
    assert_eq!((first, again, missing), (200, 409, 404));
    let (_, stored) = svc
        .admin_get(&format!("/api/v1/admin/bookings/{}", id_of(&booking)))
        .await;
    for body in [&cancelled, &stored] {
        assert_eq!(body["status"], "cancelled");
        assert_eq!(body["failure_reason"], "admin_cancelled");
        assert_eq!(body["cancelled_by"], json!(svc.admin));
        assert_eq!(body["cancel_note"], "asked by phone");
    }
    let announced: Vec<Value> = published(&svc.db.pool)
        .await
        .into_iter()
        .filter(|event| event.event_type == "BookingCancelled")
        .map(|event| event.payload["reason"].clone())
        .collect();
    assert_eq!(announced, [json!("admin_cancelled")]);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn door_staff_check_a_confirmed_booking_in_once_and_are_told_why_others_are_refused() {
    let svc = service().await;
    let (buyer, admin) = (token_for(Uuid::new_v4()), token_for(svc.admin));
    let event = Uuid::new_v4();
    let booking = svc.book(&buyer, event, 1).await;
    let here = json!({ "event_id": event });

    let (early, early_body) = svc
        .admin_post(&booking, "check-in", Some(&admin), &here)
        .await;
    svc.reserve_and_confirm(&buyer, &booking).await;
    let elsewhere = json!({ "event_id": Uuid::new_v4() });
    let (_, wrong) = svc
        .admin_post(&booking, "check-in", Some(&admin), &elsewhere)
        .await;
    let (not_admin, _) = svc
        .admin_post(&booking, "check-in", Some(&buyer), &here)
        .await;
    let (first, checked_in) = svc
        .admin_post(&booking, "check-in", Some(&admin), &here)
        .await;
    let (_, stored) = svc
        .admin_get(&format!("/api/v1/admin/bookings/{}", id_of(&booking)))
        .await;
    let (repeat, repeated) = svc
        .admin_post(&booking, "check-in", Some(&admin), &here)
        .await;

    assert_eq!((early, not_admin, first, repeat), (409, 403, 200, 409));
    assert_eq!(
        early_body,
        json!({ "error": "booking is not confirmed", "code": "not_confirmed" })
    );
    assert_eq!(wrong["code"], "wrong_event");
    assert!(checked_in["checked_in_at"].is_string());
    assert_eq!(stored["checked_in_by"], json!(svc.admin));
    assert_eq!(
        repeated,
        json!({
            "error": "booking is already checked in",
            "code": "already_checked_in",
            "checked_in_at": stored["checked_in_at"]
        })
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn two_scanners_checking_one_booking_in_at_once_admit_it_once() {
    let svc = service().await;
    let (buyer, admin) = (token_for(Uuid::new_v4()), token_for(svc.admin));
    let booking = svc.book(&buyer, Uuid::new_v4(), 1).await;
    svc.reserve_and_confirm(&buyer, &booking).await;
    let here = json!({ "event_id": event_of(&booking) });
    let mut rival = svc.db.pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM bookings FOR UPDATE")
        .execute(&mut *rival)
        .await
        .unwrap();

    let both_wait_then_the_row_is_released = async {
        eventually(
            Duration::from_secs(20),
            "both check-ins to wait",
            || async {
                let waiting: i64 = sqlx::query_scalar(
                    "SELECT count(*) FROM pg_stat_activity \
                 WHERE datname = current_database() AND wait_event_type = 'Lock'",
                )
                .fetch_one(&svc.db.pool)
                .await
                .unwrap();
                (waiting == 2).then_some(())
            },
        )
        .await;
        rival.rollback().await.unwrap();
    };
    let (left, right, ()) = tokio::join!(
        svc.admin_post(&booking, "check-in", Some(&admin), &here),
        svc.admin_post(&booking, "check-in", Some(&admin), &here),
        both_wait_then_the_row_is_released
    );

    let mut answers = [left, right];
    answers.sort_by_key(|(status, _)| *status);
    assert_eq!((answers[0].0, answers[1].0), (200, 409), "{answers:?}");
    assert_eq!(answers[1].1["code"], "already_checked_in");
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_cancelled_event_is_recorded_as_closed_once_however_often_and_by_however_many_events_it_arrives(
) {
    let svc = service().await;
    let ticketed_event_id = Uuid::new_v4();
    let cancelled = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": ticketed_event_id,
        "reason": "venue flooded",
        "cancelled_at": "2030-05-01T12:00:00Z",
    });
    let mut another = cancelled.clone();
    another["event_id"] = json!(Uuid::new_v4());
    another["reason"] = json!("a later reason");
    another["cancelled_at"] = json!("2030-05-02T12:00:00Z");

    let first = svc.deliver_json("EventCancelled", &cancelled).await;
    let redelivered = svc.deliver_json("EventCancelled", &cancelled).await;
    let second_event = svc.deliver_json("EventCancelled", &another).await;
    let rescheduled = svc.deliver_json("EventRescheduled", &cancelled).await;

    assert_eq!(
        (first, redelivered, second_event, rescheduled),
        (
            Outcome::Applied,
            Outcome::Duplicate,
            Outcome::Applied,
            Outcome::Ignored
        )
    );
    let closures: Vec<(Uuid, String, chrono::DateTime<chrono::Utc>)> =
        sqlx::query_as("SELECT event_id, reason, closed_at FROM event_closures")
            .fetch_all(&svc.db.pool)
            .await
            .unwrap();
    assert_eq!(
        closures,
        [(
            ticketed_event_id,
            "venue flooded".to_string(),
            "2030-05-01T12:00:00Z".parse().unwrap()
        )]
    );
    assert!(published_types(&svc.db.pool).await.is_empty());
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_cancelled_events_open_bookings_end_cancelled_once_and_new_bookings_and_confirmations_are_refused(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let mut open = Vec::new();
    for _ in 0..3 {
        let (status, booking) = svc
            .api
            .create_booking(&token, event, &[Uuid::new_v4()])
            .await;
        assert_eq!(status, 202);
        open.push(booking);
    }
    let reserved = seat_reserved(id_of(&open[1]), event);
    assert_eq!(
        svc.deliver_json("SeatReserved", &reserved).await,
        Outcome::Applied
    );
    svc.reserve_and_confirm(&token, &open[2]).await;
    let elsewhere = svc.api.create_booking_with_seats(&token, 1).await;
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );

    let created = svc
        .api
        .create_booking(&token, event, &[Uuid::new_v4()])
        .await;
    let confirmed = svc.confirm_as(Some(&token), &open[1]).await;
    let repeated = svc.confirm_as(Some(&token), &open[2]).await;
    let first_tick = svc.app.reaper.reap_tick().await.reaped;
    let second_tick = svc.app.reaper.reap_tick().await.reaped;

    let refused = json!({ "error": "event cancelled" });
    assert_eq!((created.0, &created.1), (409, &refused));
    assert_eq!((confirmed.0, &confirmed.1), (409, &refused));
    assert_eq!((repeated.0, &repeated.1), (409, &refused));
    assert_eq!((first_tick, second_tick), (3, 0));
    for booking in &open {
        let reaped = svc.status_of(&token, booking).await;
        assert_eq!(
            (&reaped["status"], &reaped["failure_reason"]),
            (&json!("cancelled"), &json!("event_cancelled"))
        );
    }
    assert_eq!(svc.status_of(&token, &elsewhere).await["status"], "pending");
    let mut cancelled: Vec<String> = published(&svc.db.pool)
        .await
        .into_iter()
        .filter(|event| event.event_type == "BookingCancelled")
        .map(|event| {
            assert_eq!(event.payload["reason"], "event_cancelled");
            event.payload["booking_id"].as_str().unwrap().to_string()
        })
        .collect();
    let mut expected: Vec<String> = open.iter().map(|b| id_of(b).to_string()).collect();
    cancelled.sort();
    expected.sort();
    assert_eq!(cancelled, expected);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_booking_that_cannot_be_cancelled_is_quarantined_and_the_rest_of_its_event_still_drains()
{
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let mut open = Vec::new();
    for _ in 0..3 {
        let (status, booking) = svc
            .api
            .create_booking(&token, event, &[Uuid::new_v4()])
            .await;
        assert_eq!(status, 202);
        open.push(booking);
    }
    let stuck: Uuid = id_of(&open[0]).parse().unwrap();
    sqlx::raw_sql(&format!(
        "CREATE FUNCTION refuse_cancel() RETURNS trigger LANGUAGE plpgsql AS $$ \
         BEGIN RAISE EXCEPTION 'cannot cancel' USING ERRCODE = '23514'; END $$; \
         CREATE TRIGGER refuse_cancel BEFORE UPDATE ON bookings FOR EACH ROW \
         WHEN (OLD.id = '{stuck}'::uuid AND NEW.status = 'cancelled') \
         EXECUTE FUNCTION refuse_cancel();"
    ))
    .execute(&svc.db.pool)
    .await
    .unwrap();
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );

    let first = svc.app.reaper.reap_tick().await;
    let second = svc.app.reaper.reap_tick().await;

    assert_eq!((first.reaped, first.quarantined), (2, 1));
    assert_eq!((second.reaped, second.quarantined), (0, 0));
    let quarantined: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(stuck)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    assert!(quarantined);
    assert_eq!(svc.status_of(&token, &open[0]).await["status"], "pending");
    for booking in &open[1..] {
        let reaped = svc.status_of(&token, booking).await;
        assert_eq!(
            (&reaped["status"], &reaped["failure_reason"]),
            (&json!("cancelled"), &json!("event_cancelled"))
        );
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_confirmed_booking_that_cannot_be_cancelled_is_never_quarantined_and_is_retried_while_the_rest_of_its_event_drains(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let mut open = Vec::new();
    for _ in 0..3 {
        let (status, booking) = svc
            .api
            .create_booking(&token, event, &[Uuid::new_v4()])
            .await;
        assert_eq!(status, 202);
        open.push(booking);
    }
    svc.reserve_and_confirm(&token, &open[0]).await;
    let stuck: Uuid = id_of(&open[0]).parse().unwrap();
    sqlx::raw_sql(&format!(
        "CREATE FUNCTION refuse_cancel() RETURNS trigger LANGUAGE plpgsql AS $$ \
         BEGIN RAISE EXCEPTION 'cannot cancel' USING ERRCODE = '23514'; END $$; \
         CREATE TRIGGER refuse_cancel BEFORE UPDATE ON bookings FOR EACH ROW \
         WHEN (OLD.id = '{stuck}'::uuid AND NEW.status = 'cancelled') \
         EXECUTE FUNCTION refuse_cancel();"
    ))
    .execute(&svc.db.pool)
    .await
    .unwrap();
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );

    let first = svc.app.reaper.reap_tick().await;
    let second = svc.app.reaper.reap_tick().await;
    let while_stuck = svc.status_of(&token, &open[0]).await;
    let flagged: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(stuck)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    sqlx::raw_sql("DROP TRIGGER refuse_cancel ON bookings")
        .execute(&svc.db.pool)
        .await
        .unwrap();
    let repaired = svc.app.reaper.reap_tick().await;

    assert_eq!((first.reaped, second.reaped, repaired.reaped), (2, 0, 1));
    assert_eq!(
        (first.quarantined, second.quarantined, flagged),
        (0, 0, false)
    );
    assert_eq!(while_stuck["status"], "confirmed");
    assert_eq!(
        svc.status_of(&token, &open[0]).await["failure_reason"],
        "event_cancelled"
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_pending_booking_that_cannot_be_decoded_is_quarantined_and_the_next_one_is_still_reaped()
{
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let unreadable = svc.api.create_booking_with_seats(&token, 1).await;
    let readable = svc.api.create_booking_with_seats(&token, 1).await;
    svc.backdate(&unreadable).await;
    svc.backdate(&readable).await;
    let unreadable_id: Uuid = id_of(&unreadable).parse().unwrap();
    sqlx::query("UPDATE bookings SET seat_ids = ARRAY[NULL]::uuid[] WHERE id = $1")
        .bind(unreadable_id)
        .execute(&svc.db.pool)
        .await
        .unwrap();

    let tick = svc.app.reaper.reap_tick().await;

    assert_eq!((tick.reaped, tick.quarantined), (1, 1));
    let flagged: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(unreadable_id)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    assert!(flagged);
    assert_eq!(
        svc.status_of(&token, &readable).await["failure_reason"],
        "reservation_timeout"
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_stale_pending_booking_of_a_cancelled_event_ends_with_event_cancelled_not_a_timeout() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let (status, stale) = svc
        .api
        .create_booking(&token, event, &[Uuid::new_v4()])
        .await;
    assert_eq!(status, 202);
    svc.backdate(&stale).await;
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );

    let reaped = svc.app.reaper.reap_tick().await.reaped;

    assert_eq!(reaped, 1);
    let cancelled = svc.status_of(&token, &stale).await;
    assert_eq!(
        (&cancelled["status"], &cancelled["failure_reason"]),
        (&json!("cancelled"), &json!("event_cancelled"))
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_reaper_whose_connection_drops_before_commit_leaves_the_booking_for_the_next_tick() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let (status, booking) = svc
        .api
        .create_booking(&token, event, &[Uuid::new_v4()])
        .await;
    assert_eq!(status, 202);
    let booking_id: Uuid = id_of(&booking).parse().unwrap();
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );
    sqlx::raw_sql(
        "CREATE SEQUENCE drop_before_commit; \
         CREATE FUNCTION drop_reaper_before_commit() RETURNS trigger LANGUAGE plpgsql AS $$ \
         BEGIN \
           IF nextval('drop_before_commit') = 1 THEN PERFORM pg_terminate_backend(pg_backend_pid()); END IF; \
           RETURN NULL; \
         END $$; \
         CREATE CONSTRAINT TRIGGER drop_before_commit AFTER UPDATE ON bookings \
         DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.status = 'cancelled') \
         EXECUTE FUNCTION drop_reaper_before_commit();",
    )
    .execute(&svc.db.pool)
    .await
    .unwrap();

    let first = svc.app.reaper.reap_tick().await;
    let second = svc.app.reaper.reap_tick().await;

    assert_eq!((first.reaped, first.quarantined), (0, 0));
    assert_eq!((second.reaped, second.quarantined), (1, 0));
    let quarantined: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(booking_id)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    assert!(!quarantined);
    let cancelled = svc.status_of(&token, &booking).await;
    assert_eq!(
        (&cancelled["status"], &cancelled["failure_reason"]),
        (&json!("cancelled"), &json!("event_cancelled"))
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_held_booking_whose_expiry_fails_is_not_quarantined_and_expires_on_a_later_tick() {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    svc.deliver_json(
        "SeatReserved",
        &seat_reserved(id_of(&booking), event_of(&booking)),
    )
    .await;
    svc.expire_hold(&booking).await;
    sqlx::raw_sql(
        "CREATE SEQUENCE refuse_expiry_once; \
         CREATE FUNCTION refuse_expiry_once_fn() RETURNS trigger LANGUAGE plpgsql AS $$ \
         BEGIN \
           IF nextval('refuse_expiry_once') = 1 THEN \
             RAISE EXCEPTION 'expiry refused' USING ERRCODE = '23514'; \
           END IF; \
           RETURN NEW; \
         END $$; \
         CREATE TRIGGER refuse_expiry BEFORE UPDATE ON bookings FOR EACH ROW \
         WHEN (OLD.status = 'held' AND NEW.status = 'cancelled') \
         EXECUTE FUNCTION refuse_expiry_once_fn();",
    )
    .execute(&svc.db.pool)
    .await
    .unwrap();

    let first = svc.app.reaper.reap_tick().await;
    let quarantined: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(id_of(&booking).parse::<Uuid>().unwrap())
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    let second = svc.app.reaper.reap_tick().await;

    assert_eq!((first.reaped, first.quarantined), (0, 0));
    assert!(!quarantined);
    assert_eq!((second.reaped, second.quarantined), (1, 0));
    let expired = svc.status_of(&token, &booking).await;
    assert_eq!(expired["failure_reason"], "hold_expired");
}

struct CommitLandsThenFails {
    inner: PgTransactor,
    watched: Uuid,
    armed: Arc<AtomicBool>,
}

#[async_trait]
impl Transactor for CommitLandsThenFails {
    async fn begin(&self) -> Result<Tx, BookingError> {
        Ok(Tx::new(Box::new(LandsThenFails {
            inner: self.inner.begin().await?,
            watched: self.watched,
            armed: Arc::clone(&self.armed),
        })))
    }

    async fn begin_read_only(&self) -> Result<Tx, BookingError> {
        self.begin().await
    }
}

struct LandsThenFails {
    inner: Tx,
    watched: Uuid,
    armed: Arc<AtomicBool>,
}

#[async_trait]
impl TxBackend for LandsThenFails {
    fn conn(&mut self) -> &mut PgConnection {
        self.inner.conn()
    }

    async fn commit(mut self: Box<Self>) -> Result<(), BookingError> {
        let cancels_here =
            sqlx::query_scalar::<_, String>("SELECT status FROM bookings WHERE id = $1")
                .bind(self.watched)
                .fetch_optional(&mut *self.inner.conn())
                .await
                .map_err(database_error)?
                == Some("cancelled".to_string());
        self.inner.commit().await?;
        if cancels_here && self.armed.swap(false, Ordering::SeqCst) {
            return Err(BookingError::Repository {
                message: "connection reset after the commit landed".to_string(),
                sqlstate: None,
            });
        }
        Ok(())
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_cancel_whose_commit_landed_before_the_connection_failed_is_reaped_once_and_not_quarantined(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let event = Uuid::new_v4();
    let (status, booking) = svc
        .api
        .create_booking(&token, event, &[Uuid::new_v4()])
        .await;
    assert_eq!(status, 202);
    let booking_id: Uuid = id_of(&booking).parse().unwrap();
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event,
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );
    let armed = Arc::new(AtomicBool::new(true));
    let reaper = ReapPendingBookingsUseCase::new(
        Arc::new(CommitLandsThenFails {
            inner: PgTransactor::new(svc.db.pool.clone()),
            watched: booking_id,
            armed: Arc::clone(&armed),
        }),
        Arc::new(PostgresBookingRepository::new()),
        120,
        100,
        20,
    );

    let outcome = reaper.reap_tick().await;

    assert!(!armed.load(Ordering::SeqCst));
    assert_eq!((outcome.reaped, outcome.quarantined), (1, 0));
    let cancelled_events: Vec<Published> = published(&svc.db.pool)
        .await
        .into_iter()
        .filter(|event| {
            event.event_type == "BookingCancelled"
                && event.payload["booking_id"] == json!(booking_id)
        })
        .collect();
    assert_eq!(cancelled_events.len(), 1);
    let quarantined: bool =
        sqlx::query_scalar("SELECT reap_quarantined_at IS NOT NULL FROM bookings WHERE id = $1")
            .bind(booking_id)
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    assert!(!quarantined);
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_held_booking_quarantined_before_an_older_binary_held_it_is_still_expired_by_the_next_tick(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.api.create_booking_with_seats(&token, 1).await;
    let booking_id: Uuid = id_of(&booking).parse().unwrap();
    sqlx::query("UPDATE bookings SET reap_quarantined_at = now() WHERE id = $1")
        .bind(booking_id)
        .execute(&svc.db.pool)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE bookings SET status = 'held', hold_expires_at = now() - interval '1 second' WHERE id = $1",
    )
    .bind(booking_id)
    .execute(&svc.db.pool)
    .await
    .unwrap();

    let tick = svc.app.reaper.reap_tick().await;

    assert_eq!((tick.reaped, tick.quarantined), (1, 0));
    let expired = svc.status_of(&token, &booking).await;
    assert_eq!(
        (&expired["status"], &expired["failure_reason"]),
        (&json!("cancelled"), &json!("hold_expired"))
    );
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn checkout_publishes_the_frozen_amount_once_and_closes_the_discount_door() {
    use reqwest::Method;

    let svc = service_with(true).await;
    let token = token_for(Uuid::new_v4());
    let stranger = token_for(Uuid::new_v4());
    let booking = svc.hold_priced(&token, 1_000).await;
    let free = svc.hold_priced(&token, 0).await;
    let unpriced = svc.api.create_booking_with_seats(&token, 1).await;
    let expired = svc.hold_priced(&token, 500).await;
    svc.expire_hold(&expired).await;
    let waiting = svc.hold_priced(&token, 700).await;
    svc.ask_for_discount(&token, &waiting, 10).await;

    let anonymous = svc.checkout_as(None, &booking).await.0;
    let not_theirs = svc.checkout_as(Some(&stranger), &booking).await.0;
    let refusals = [
        svc.checkout_as(Some(&token), &unpriced).await.0,
        svc.checkout_as(Some(&token), &free).await.0,
        svc.checkout_as(Some(&token), &expired).await.0,
        svc.checkout_as(Some(&token), &waiting).await.0,
    ];
    let before = published_types(&svc.db.pool).await;

    let (status, body) = svc.checkout_as(Some(&token), &booking).await;
    let repeated = svc.checkout_as(Some(&token), &booking).await;
    let after = published(&svc.db.pool).await;
    let discount = svc
        .discount_as(Method::POST, Some(&token), &booking, Some(10))
        .await;
    let withdraw = svc
        .discount_as(Method::DELETE, Some(&token), &booking, None)
        .await;
    let read = svc.status_of(&token, &booking).await;
    let free_read = svc.status_of(&token, &free).await;

    assert_eq!((anonymous, not_theirs), (401, 404));
    assert_eq!(refusals, [409, 409, 409, 409]);
    assert!(!before.iter().any(|t| t == "BookingPaymentRequested"));
    assert_eq!(status, 202);
    assert_eq!(body["payment_required"], true);
    assert_eq!(body["status"], "held");
    assert_eq!(repeated.0, 202);
    let requested: Vec<_> = after
        .iter()
        .filter(|event| event.event_type == "BookingPaymentRequested")
        .collect();
    assert_eq!(requested.len(), 1);
    assert_eq!(requested[0].aggregate_type, "booking");
    assert_eq!(requested[0].payload["booking_id"], id_of(&booking));
    assert_eq!(requested[0].payload["amount_minor"], 1_000);
    assert_eq!(requested[0].payload["currency"], "VND");
    assert!(requested[0].payload["hold_expires_at"].is_string());
    assert_eq!(discount.0, 409);
    assert_eq!(withdraw.0, 200);
    assert_eq!(read["payment_required"], true);
    assert_eq!(free_read["payment_required"], false);
    let marked: Option<chrono::DateTime<chrono::Utc>> =
        sqlx::query_scalar("SELECT payment_requested_at FROM bookings WHERE id = $1")
            .bind(id_of(&booking).parse::<Uuid>().unwrap())
            .fetch_one(&svc.db.pool)
            .await
            .unwrap();
    assert!(marked.is_some());
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn checkout_of_a_cancelled_events_booking_is_refused_and_two_at_once_both_answer_202_and_publish_once(
) {
    let svc = service().await;
    let token = token_for(Uuid::new_v4());
    let booking = svc.hold_priced(&token, 1_000).await;
    let closed = svc.hold_priced(&token, 1_000).await;
    let closure = json!({
        "event_id": Uuid::new_v4(),
        "ticketed_event_id": event_of(&closed),
        "reason": "venue flooded",
        "cancelled_at": chrono::Utc::now(),
    });
    assert_eq!(
        svc.deliver_json("EventCancelled", &closure).await,
        Outcome::Applied
    );

    let refused = svc.checkout_as(Some(&token), &closed).await;
    let (first, second) = tokio::join!(
        svc.checkout_as(Some(&token), &booking),
        svc.checkout_as(Some(&token), &booking)
    );
    let mut statuses = [first.0, second.0];
    statuses.sort();
    let requested = published(&svc.db.pool)
        .await
        .into_iter()
        .filter(|event| event.event_type == "BookingPaymentRequested")
        .count();

    assert_eq!(refused, (409, json!({ "error": "event cancelled" })));
    assert_eq!(statuses, [202, 202]);
    assert_eq!(requested, 1);
}
