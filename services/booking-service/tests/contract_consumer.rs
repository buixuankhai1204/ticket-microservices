use std::sync::Arc;

use booking_service::adapter::messaging::kafka::consumer::{
    ApplyDiscountHandler, CancelBookingHandler, EventCancelledHandler, HoldBookingHandler,
    RejectDiscountHandler, SagaHandler,
};
use booking_service::adapter::repository::postgres::PostgresBookingRepository;
use booking_service::platform::port::{BookingRepository, PgTransactor, Transactor};
use booking_service::usecase::{
    ApplyDiscountUseCase, CancelBookingUseCase, HoldBookingUseCase, RecordEventClosureUseCase,
    RejectDiscountUseCase,
};
use pact_consumer::prelude::*;
use sqlx::postgres::PgPoolOptions;
use uuid::Uuid;

const PACT_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/pacts");

const UUID_PATTERN: &str = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const TIMESTAMP_PATTERN: &str = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$";

const EVENT_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const BOOKING_ID: &str = "3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90";
const TICKETED_EVENT_ID: &str = "0d6f4b1a-93c2-4e55-8f3a-2b7c5d9e1a44";
const SEAT_ID: &str = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const USER_ID: &str = "5e8d1f3a-2b64-4c97-b0a1-9d3c7e4f6a21";
const REQUEST_ID: &str = "c4a7e2d9-6f13-4b58-a2e0-7b9d1c3f5e68";

struct Example {
    event_type: String,
    body: Vec<u8>,
}

fn examples(pact: &PactBuilder) -> Vec<Example> {
    pact.messages()
        .map(|message| Example {
            event_type: message.contents.metadata["event_type"]
                .as_str()
                .unwrap()
                .to_string(),
            body: message.contents.contents.value().unwrap().to_vec(),
        })
        .collect()
}

fn example_of<'a>(examples: &'a [Example], event_type: &str) -> &'a Example {
    examples
        .iter()
        .find(|example| example.event_type == event_type)
        .unwrap_or_else(|| panic!("the pact has no {event_type} interaction"))
}

fn handlers() -> (
    HoldBookingHandler,
    CancelBookingHandler,
    EventCancelledHandler,
) {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://nobody@127.0.0.1:1/none")
        .unwrap();
    let transactor: Arc<dyn Transactor> = Arc::new(PgTransactor::new(pool));
    let repository: Arc<dyn BookingRepository> = Arc::new(PostgresBookingRepository::new());
    (
        HoldBookingHandler::new(
            Arc::new(HoldBookingUseCase::new(
                transactor.clone(),
                repository.clone(),
                chrono::TimeDelta::minutes(10),
            )),
            "",
        ),
        CancelBookingHandler::new(
            Arc::new(CancelBookingUseCase::new(
                transactor.clone(),
                repository.clone(),
            )),
            "",
        ),
        EventCancelledHandler::new(
            Arc::new(RecordEventClosureUseCase::new(transactor, repository)),
            "",
        ),
    )
}

fn membership_handlers() -> (ApplyDiscountHandler, RejectDiscountHandler) {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://nobody@127.0.0.1:1/none")
        .unwrap();
    let transactor: Arc<dyn Transactor> = Arc::new(PgTransactor::new(pool));
    let repository: Arc<dyn BookingRepository> = Arc::new(PostgresBookingRepository::new());
    (
        ApplyDiscountHandler::new(
            Arc::new(ApplyDiscountUseCase::new(
                transactor.clone(),
                repository.clone(),
            )),
            "",
        ),
        RejectDiscountHandler::new(
            Arc::new(RejectDiscountUseCase::new(transactor, repository)),
            "",
        ),
    )
}

fn parse<H: SagaHandler>(handler: &H, example: &Example) -> H::Event {
    assert_eq!(
        example.event_type,
        handler.event_type(),
        "the consumer filters on the event_type header the provider promises"
    );
    serde_json::from_slice(&example.body).expect("the consumer must understand the pact example")
}

fn uuid(raw: &str) -> Uuid {
    raw.parse().unwrap()
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn seat_outcomes_and_event_cancellations_from_the_event_service_are_understood_by_the_booking_consumers(
) {
    std::env::set_var("PACT_DO_NOT_TRACK", "true");
    let mut pact = PactBuilder::new_v4("booking-service", "event-service");
    pact.with_output_dir(PACT_DIR)
        .message_interaction("seats were reserved for a booking", |mut i| {
            i.given("a booking is waiting for its seats");
            i.metadata("event_type", "SeatReserved");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "seat_ids": each_like!(term!(UUID_PATTERN, SEAT_ID)),
                "total_price_minor": like!(12550),
                "reserved_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        })
        .message_interaction("seats could not be reserved for a booking", |mut i| {
            i.given("a booking is waiting for its seats");
            i.metadata("event_type", "SeatReservationFailed");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "seat_ids": each_like!(term!(UUID_PATTERN, SEAT_ID)),
                "reason": term!("^(seat_unavailable|seat_not_found|event_not_found|event_ended)$", "seat_unavailable"),
                "failed_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        })
        .message_interaction("an on-sale event was cancelled", |mut i| {
            i.given("an event is on sale");
            i.metadata("event_type", "EventCancelled");
            i.metadata("event_id", EVENT_ID);
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "reason": like!("The venue is flooded"),
                "cancelled_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        });
    let examples = examples(&pact);
    let (confirm, cancel, close) = handlers();
    assert_eq!(close.group_id(), "booking-service-EventCancelled");

    let reserved = parse(&confirm, example_of(&examples, "SeatReserved"));
    let failed = parse(&cancel, example_of(&examples, "SeatReservationFailed"));

    assert_eq!(reserved.event_id, uuid(EVENT_ID));
    assert_eq!(reserved.booking_id, uuid(BOOKING_ID));
    assert_eq!(reserved.ticketed_event_id, uuid(TICKETED_EVENT_ID));
    assert_eq!(reserved.seat_ids, [uuid(SEAT_ID)]);
    assert_eq!(reserved.total_price_minor, Some(12550));
    assert_eq!(
        reserved.reserved_at.to_rfc3339(),
        "2030-05-01T12:00:00+00:00"
    );
    assert_eq!(failed.event_id, uuid(EVENT_ID));
    assert_eq!(failed.booking_id, uuid(BOOKING_ID));
    assert_eq!(failed.ticketed_event_id, uuid(TICKETED_EVENT_ID));
    assert_eq!(failed.seat_ids, [uuid(SEAT_ID)]);
    assert_eq!(failed.reason, "seat_unavailable");
    assert_eq!(failed.failed_at.to_rfc3339(), "2030-05-01T12:00:00+00:00");

    let closed = parse(&close, example_of(&examples, "EventCancelled"));
    assert_eq!(closed.event_id, uuid(EVENT_ID));
    assert_eq!(closed.ticketed_event_id, uuid(TICKETED_EVENT_ID));
    assert_eq!(closed.reason, "The venue is flooded");
    assert_eq!(
        closed.cancelled_at.to_rfc3339(),
        "2030-05-01T12:00:00+00:00"
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn star_redemption_answers_from_the_user_service_are_understood_by_the_booking_consumers() {
    std::env::set_var("PACT_DO_NOT_TRACK", "true");
    let mut pact = PactBuilder::new_v4("booking-service", "user-service");
    pact.with_output_dir(PACT_DIR)
        .message_interaction("stars were redeemed for a booking", |mut i| {
            i.given("a booking has a pending star redemption request");
            i.metadata("event_type", "StarsRedeemed");
            i.metadata("event_id", EVENT_ID);
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "request_id": term!(UUID_PATTERN, REQUEST_ID),
                "stars": like!(20),
                "discount_percent": like!(10),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        })
        .message_interaction("stars could not be redeemed for a booking", |mut i| {
            i.given("a booking has a pending star redemption request");
            i.metadata("event_type", "StarRedemptionRejected");
            i.metadata("event_id", EVENT_ID);
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "request_id": term!(UUID_PATTERN, REQUEST_ID),
                "stars": like!(20),
                "reason": term!("^(invalid_amount|tier_limit|insufficient_stars|booking_closed|already_redeemed)$", "insufficient_stars"),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        });
    let examples = examples(&pact);
    let (apply, reject) = membership_handlers();
    assert_eq!(apply.group_id(), "booking-service-StarsRedeemed");
    assert_eq!(reject.group_id(), "booking-service-StarRedemptionRejected");

    let redeemed = parse(&apply, example_of(&examples, "StarsRedeemed"));
    let rejected = parse(&reject, example_of(&examples, "StarRedemptionRejected"));

    assert_eq!(redeemed.event_id, uuid(EVENT_ID));
    assert_eq!(redeemed.booking_id, uuid(BOOKING_ID));
    assert_eq!(redeemed.user_id, uuid(USER_ID));
    assert_eq!(redeemed.request_id, uuid(REQUEST_ID));
    assert_eq!(redeemed.stars, 20);
    assert_eq!(redeemed.discount_percent, 10);
    assert_eq!(
        redeemed.occurred_at.to_rfc3339(),
        "2030-05-01T12:00:00+00:00"
    );
    assert_eq!(rejected.event_id, uuid(EVENT_ID));
    assert_eq!(rejected.booking_id, uuid(BOOKING_ID));
    assert_eq!(rejected.user_id, uuid(USER_ID));
    assert_eq!(rejected.request_id, uuid(REQUEST_ID));
    assert_eq!(rejected.stars, 20);
    assert_eq!(rejected.reason.as_str(), "insufficient_stars");
}
