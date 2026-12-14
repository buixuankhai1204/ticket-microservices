use std::time::Duration;

use chrono::NaiveDate;
use pact_consumer::prelude::*;
use user_service::adapter::email::HttpEmailGateway;
use user_service::adapter::messaging::kafka::{
    parse_booking_event, parse_event_event, BookingStarCommand, Parsed, TicketedEventCommand,
};
use user_service::adapter::payment::HttpPaymentGateway;
use user_service::domain::{
    ChargeRequest, DunningEmail, EmailGateway, PaymentError, PaymentGateway, PaymentMethodError,
};
use user_service::usecase::{BookingStarEvent, RedeemStarsInput, WithdrawRedemptionInput};
use uuid::Uuid;

const PACT_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/pacts");
const API_KEY: &str = "test-key";
const IDEMPOTENCY_KEY_PATTERN: &str = "^renew:[0-9a-f-]{36}:[0-9]{4}-[0-9]{2}-[0-9]{2}(:[0-9]+)?$";
const UUID_PATTERN: &str = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const TIMESTAMP_PATTERN: &str = r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$";
const EVENT_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const BOOKING_ID: &str = "3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90";
const REQUEST_ID: &str = "5b8e2d7a-1c34-4a69-b0f1-6e9d3c2a7f18";
const USER_ID: &str = "9c1d0a64-7e1b-4f55-8f0a-2b6f3d4e5a61";
const TICKETED_EVENT_ID: &str = "0d6f4b1a-93c2-4e55-8f3a-2b7c5d9e1a44";
const SEAT_ID: &str = "a1b2c3d4-e5f6-4789-8abc-def012345678";
const EXAMPLE_IDEMPOTENCY_KEY: &str = "renew:3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90:2031-03-31";

fn charge(payment_method_id: &str) -> ChargeRequest {
    ChargeRequest {
        amount_minor: 1999,
        currency: "USD".to_string(),
        payment_method_id: payment_method_id.to_string(),
        idempotency_key: EXAMPLE_IDEMPOTENCY_KEY.to_string(),
    }
}

fn charge_interaction(
    pact: &mut PactBuilder,
    description: &str,
    state: &str,
    payment_method_id: &str,
    status: u16,
    response: JsonPattern,
) {
    pact.interaction(description, "", |mut i| {
        i.given(state);
        i.request
            .post()
            .path("/v1/charges")
            .header("Authorization", format!("Bearer {API_KEY}"))
            .header(
                "Idempotency-Key",
                term!(IDEMPOTENCY_KEY_PATTERN, EXAMPLE_IDEMPOTENCY_KEY),
            )
            .json_body(json_pattern!({
                "amount_minor": 1999,
                "currency": "USD",
                "payment_method_id": payment_method_id
            }));
        i.response.status(status).json_body(response);
        i
    });
}

fn ownership_interaction(
    pact: &mut PactBuilder,
    description: &str,
    state: &str,
    payment_method_id: &str,
    owned: bool,
) {
    pact.interaction(description, "", |mut i| {
        i.given(state);
        i.request
            .post()
            .path("/v1/payment_methods/verify")
            .header("Authorization", format!("Bearer {API_KEY}"))
            .json_body(json_pattern!({
                "customer_id": like!("3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90"),
                "payment_method_id": payment_method_id
            }));
        i.response
            .status(200)
            .json_body(json_pattern!({ "owned": owned }));
        i
    });
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_payment_provider_ownership_api_means_what_the_gateway_assumes() {
    let mut pact = PactBuilder::new_v4("user-service", "payment-provider");
    pact.with_output_dir(PACT_DIR);
    ownership_interaction(
        &mut pact,
        "a check of a payment method the customer saved",
        "the payment method pm_card_visa belongs to the customer",
        "pm_card_visa",
        true,
    );
    ownership_interaction(
        &mut pact,
        "a check of a payment method of another customer",
        "the payment method pm_card_someoneElse belongs to another customer",
        "pm_card_someoneElse",
        false,
    );
    let provider = pact.start_mock_server(None, None);
    let gateway = HttpPaymentGateway::new(
        provider.url().as_str(),
        API_KEY.to_string(),
        Duration::from_secs(5),
    )
    .unwrap();
    let customer = Uuid::parse_str("3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90").unwrap();

    let own = gateway
        .verify_payment_method(customer, "pm_card_visa")
        .await;
    let foreign = gateway
        .verify_payment_method(customer, "pm_card_someoneElse")
        .await;

    assert!(own.is_ok(), "{own:?}");
    assert!(
        matches!(foreign, Err(PaymentMethodError::NotOwned)),
        "{foreign:?}"
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_payment_provider_charge_api_means_what_the_gateway_assumes() {
    let mut pact = PactBuilder::new_v4("user-service", "payment-provider");
    pact.with_output_dir(PACT_DIR);
    charge_interaction(
        &mut pact,
        "a charge for a chargeable card",
        "the payment method pm_card_visa can be charged",
        "pm_card_visa",
        201,
        json_pattern!({ "id": like!("ch_3PqXk2") }),
    );
    for (method, code) in [
        ("pm_card_chargeDeclined", "card_declined"),
        ("pm_card_expired", "expired_card"),
        ("pm_card_insufficientFunds", "insufficient_funds"),
    ] {
        charge_interaction(
            &mut pact,
            &format!("a charge for a card that is declined with {code}"),
            &format!("the payment method {method} is declined with {code}"),
            method,
            402,
            json_pattern!({ "error": { "code": code } }),
        );
    }
    charge_interaction(
        &mut pact,
        "a charge while the provider is rate limiting",
        "the provider is rate limiting",
        "pm_card_rateLimited",
        429,
        json_pattern!({ "error": { "code": "rate_limited" } }),
    );
    charge_interaction(
        &mut pact,
        "a charge while the provider is down",
        "the provider is unavailable",
        "pm_card_providerDown",
        503,
        json_pattern!({ "error": { "code": "unavailable" } }),
    );
    charge_interaction(
        &mut pact,
        "a charge with an API key the provider rejects",
        "the API key is not accepted",
        "pm_card_badKey",
        401,
        json_pattern!({ "error": { "code": "card_declined" } }),
    );
    charge_interaction(
        &mut pact,
        "a charge the provider cannot process",
        "the provider cannot process the request",
        "pm_card_unprocessable",
        422,
        json_pattern!({ "error": { "code": "card_declined" } }),
    );
    let provider = pact.start_mock_server(None, None);
    let gateway = HttpPaymentGateway::new(
        provider.url().as_str(),
        API_KEY.to_string(),
        Duration::from_secs(5),
    )
    .unwrap();

    let approved = gateway.charge(charge("pm_card_visa")).await.unwrap();
    assert_eq!(approved.provider_charge_id, "ch_3PqXk2");

    for (method, want) in [
        ("pm_card_chargeDeclined", "card_declined"),
        ("pm_card_expired", "expired_card"),
        ("pm_card_insufficientFunds", "insufficient_funds"),
    ] {
        match gateway.charge(charge(method)).await {
            Err(PaymentError::Declined { code }) => assert_eq!(code, want),
            other => panic!("{method}: expected Declined({want}), got {other:?}"),
        }
    }

    for method in [
        "pm_card_rateLimited",
        "pm_card_providerDown",
        "pm_card_badKey",
        "pm_card_unprocessable",
    ] {
        let result = gateway.charge(charge(method)).await;
        assert!(
            matches!(result, Err(PaymentError::Transient(_))),
            "{method}: expected Transient, got {result:?}"
        );
    }
}

fn dunning_email(template: &str) -> DunningEmail {
    DunningEmail {
        to_user_id: Uuid::parse_str("3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90").unwrap(),
        subscription_id: Uuid::parse_str("9c1d0a64-7e1b-4f55-8f0a-2b6f3d4e5a61").unwrap(),
        template: template.to_string(),
        idempotency_key: Uuid::parse_str("0b9e7c52-3a1d-4c8e-b2f4-6d5a1e9c7f30").unwrap(),
        period_end: NaiveDate::from_ymd_opt(2031, 3, 31).unwrap(),
        amount_minor: 1999,
        currency: "USD".to_string(),
        dunning_attempt: 2,
        dunning_max: 4,
    }
}

fn email_interaction(
    pact: &mut PactBuilder,
    description: &str,
    state: &str,
    template: &str,
    status: u16,
) {
    pact.interaction(description, "", |mut i| {
        i.given(state);
        i.request
            .post()
            .path("/v1/emails")
            .header("Authorization", format!("Bearer {API_KEY}"))
            .header(
                "Idempotency-Key",
                term!(
                    "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
                    "0b9e7c52-3a1d-4c8e-b2f4-6d5a1e9c7f30"
                ),
            )
            .json_body(json_pattern!({
                "to_user_id": like!("3f2b8c1e-5a47-4d0e-9a52-1c6f0e7d2b90"),
                "subscription_id": like!("9c1d0a64-7e1b-4f55-8f0a-2b6f3d4e5a61"),
                "template": template,
                "period_end": like!("2031-03-31"),
                "amount_minor": like!(1999),
                "currency": like!("USD"),
                "dunning_attempt": like!(2),
                "dunning_max": like!(4)
            }));
        i.response.status(status);
        i
    });
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_email_provider_api_means_what_the_gateway_assumes() {
    let mut pact = PactBuilder::new_v4("user-service", "email-provider");
    pact.with_output_dir(PACT_DIR);
    email_interaction(
        &mut pact,
        "a dunning email the provider accepts",
        "the template dunning_card_declined exists",
        "dunning_card_declined",
        202,
    );
    email_interaction(
        &mut pact,
        "a dunning email with a template the provider does not know",
        "the template dunning_unknown_template does not exist",
        "dunning_unknown_template",
        422,
    );
    email_interaction(
        &mut pact,
        "a dunning email while the provider is down",
        "the email provider is unavailable",
        "dunning_provider_down",
        503,
    );
    let provider = pact.start_mock_server(None, None);
    let gateway = HttpEmailGateway::new(
        provider.url().as_str(),
        API_KEY.to_string(),
        Duration::from_secs(5),
    )
    .unwrap();

    gateway
        .send(dunning_email("dunning_card_declined"))
        .await
        .unwrap();
    for template in ["dunning_unknown_template", "dunning_provider_down"] {
        let result = gateway.send(dunning_email(template)).await;
        assert!(
            result.is_err(),
            "{template}: expected an error, got {result:?}"
        );
    }
}

#[test]
fn booking_outcomes_from_the_booking_service_are_understood_by_the_star_consumer() {
    std::env::set_var("PACT_DO_NOT_TRACK", "true");
    let mut pact = PactBuilder::new_v4("user-service", "booking-service");
    pact.with_output_dir(PACT_DIR)
        .message_interaction("a booking was confirmed", |mut i| {
            i.given("a held booking has just been confirmed");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "BookingConfirmed");
            i.metadata("event_id", EVENT_ID);
            i.metadata("topic", "booking.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "seat_ids": each_like!(term!(UUID_PATTERN, SEAT_ID)),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        })
        .message_interaction("a booking was cancelled", |mut i| {
            i.given("a confirmed booking has just been cancelled");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "BookingCancelled");
            i.metadata("event_id", EVENT_ID);
            i.metadata("topic", "booking.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "seat_ids": each_like!(term!(UUID_PATTERN, SEAT_ID)),
                "reason": like!("user_cancelled"),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        })
        .message_interaction("a star redemption was withdrawn", |mut i| {
            i.given("the owner of a held booking has removed its discount");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "StarRedemptionWithdrawn");
            i.metadata("event_id", EVENT_ID);
            i.metadata("topic", "booking.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "request_id": term!(UUID_PATTERN, REQUEST_ID),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        });
    let messages: Vec<(String, String, Vec<u8>)> = pact
        .messages()
        .map(|message| {
            let header = |name: &str| {
                message.contents.metadata[name]
                    .as_str()
                    .unwrap()
                    .to_string()
            };
            (
                header("event_type"),
                header("event_id"),
                message.contents.contents.value().unwrap().to_vec(),
            )
        })
        .collect();
    assert_eq!(messages.len(), 3);

    let expected = BookingStarEvent {
        event_id: Uuid::parse_str(EVENT_ID).unwrap(),
        booking_id: Uuid::parse_str(BOOKING_ID).unwrap(),
        user_id: Uuid::parse_str(USER_ID).unwrap(),
        ticketed_event_id: Uuid::parse_str(TICKETED_EVENT_ID).unwrap(),
    };
    for (event_type, event_id, body) in messages {
        match parse_booking_event(&event_type, Some(&event_id), Some(&body)) {
            Parsed::Event(BookingStarCommand::Earn(event)) if event_type == "BookingConfirmed" => {
                assert_eq!(event, expected)
            }
            Parsed::Event(BookingStarCommand::Revoke(event))
                if event_type == "BookingCancelled" =>
            {
                assert_eq!(event, expected)
            }
            Parsed::Event(BookingStarCommand::Withdraw(input))
                if event_type == "StarRedemptionWithdrawn" =>
            {
                assert_eq!(
                    input,
                    WithdrawRedemptionInput {
                        event_id: Uuid::parse_str(EVENT_ID).unwrap(),
                        request_id: Uuid::parse_str(REQUEST_ID).unwrap(),
                        booking_id: Uuid::parse_str(BOOKING_ID).unwrap(),
                        user_id: Uuid::parse_str(USER_ID).unwrap(),
                    }
                )
            }
            Parsed::Event(_) => panic!("{event_type} drove the wrong star command"),
            Parsed::Skip => panic!("{event_type} was skipped by the consumer"),
            Parsed::Poison(reason) => panic!("{event_type} is poison to the consumer: {reason}"),
        }
    }
}

#[test]
fn a_star_redemption_request_from_the_booking_service_is_understood_by_the_star_consumer() {
    std::env::set_var("PACT_DO_NOT_TRACK", "true");
    let mut pact = PactBuilder::new_v4("user-service", "booking-service");
    pact.with_output_dir(PACT_DIR).message_interaction(
        "a buyer asked to spend stars on a held booking",
        |mut i| {
            i.given("a held booking has a pending star discount");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "StarRedemptionRequested");
            i.metadata("event_id", EVENT_ID);
            i.metadata("topic", "booking.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "booking_id": term!(UUID_PATTERN, BOOKING_ID),
                "user_id": term!(UUID_PATTERN, USER_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "stars": like!(20),
                "occurred_at": term!(TIMESTAMP_PATTERN, "2030-05-01T12:00:00Z")
            }));
            i
        },
    );
    let message = pact.messages().next().unwrap();
    let event_type = message.contents.metadata["event_type"].as_str().unwrap();
    let event_id = message.contents.metadata["event_id"].as_str().unwrap();
    let body = message.contents.contents.value().unwrap();

    match parse_booking_event(event_type, Some(event_id), Some(&body)) {
        Parsed::Event(BookingStarCommand::Redeem(input)) => assert_eq!(
            input,
            RedeemStarsInput {
                event_id: Uuid::parse_str(EVENT_ID).unwrap(),
                request_id: Uuid::parse_str(EVENT_ID).unwrap(),
                booking_id: Uuid::parse_str(BOOKING_ID).unwrap(),
                user_id: Uuid::parse_str(USER_ID).unwrap(),
                ticketed_event_id: Uuid::parse_str(TICKETED_EVENT_ID).unwrap(),
                stars: 20,
            }
        ),
        Parsed::Event(_) => panic!("{event_type} drove the wrong star command"),
        Parsed::Skip => panic!("{event_type} was skipped by the consumer"),
        Parsed::Poison(reason) => panic!("{event_type} is poison to the consumer: {reason}"),
    }
}

#[test]
fn reschedules_and_cancellations_from_the_event_service_are_understood_by_the_email_consumer() {
    std::env::set_var("PACT_DO_NOT_TRACK", "true");
    let mut pact = PactBuilder::new_v4("user-service", "event-service");
    pact.with_output_dir(PACT_DIR)
        .message_interaction("an on-sale event was rescheduled", |mut i| {
            i.given("an event is on sale");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "EventRescheduled");
            i.metadata("topic", "event.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "name": like!("Gala"),
                "venue": like!("Hall"),
                "old_starts_at": term!(TIMESTAMP_PATTERN, "2031-05-01T19:00:00Z"),
                "old_ends_at": term!(TIMESTAMP_PATTERN, "2031-05-01T22:00:00Z"),
                "new_starts_at": term!(TIMESTAMP_PATTERN, "2031-06-02T20:15:00Z"),
                "new_ends_at": term!(TIMESTAMP_PATTERN, "2031-06-02T23:00:00Z"),
                "rescheduled_at": term!(TIMESTAMP_PATTERN, "2031-04-01T09:00:00Z")
            }));
            i
        })
        .message_interaction("an on-sale event was cancelled", |mut i| {
            i.given("an event is on sale");
            i.metadata("contentType", "application/json");
            i.metadata("event_type", "EventCancelled");
            i.metadata("topic", "event.events");
            i.json_body(json_pattern!({
                "event_id": term!(UUID_PATTERN, EVENT_ID),
                "ticketed_event_id": term!(UUID_PATTERN, TICKETED_EVENT_ID),
                "reason": like!("The venue is flooded"),
                "cancelled_at": term!(TIMESTAMP_PATTERN, "2031-04-02T09:00:00Z")
            }));
            i
        });
    let commands: Vec<TicketedEventCommand> = pact
        .messages()
        .map(|message| {
            let event_type = message.contents.metadata["event_type"].as_str().unwrap();
            let body = message.contents.contents.value().unwrap();
            match parse_event_event(event_type, Some(&body)) {
                Parsed::Event(command) => command,
                Parsed::Skip => panic!("{event_type} was skipped by the consumer"),
                Parsed::Poison(reason) => {
                    panic!("{event_type} is poison to the consumer: {reason}")
                }
            }
        })
        .collect();

    let [TicketedEventCommand::Reschedule(rescheduled), TicketedEventCommand::Cancel(cancelled)] =
        commands.as_slice()
    else {
        panic!("unexpected commands: {commands:?}");
    };
    let ticketed_event_id = Uuid::parse_str(TICKETED_EVENT_ID).unwrap();
    assert_eq!(rescheduled.event_id, Uuid::parse_str(EVENT_ID).unwrap());
    assert_eq!(rescheduled.ticketed_event_id, ticketed_event_id);
    assert!(rescheduled.validate().is_ok());
    let notice = rescheduled.notice();
    assert_eq!(
        (notice.name.as_str(), notice.venue.as_str()),
        ("Gala", "Hall")
    );
    assert_eq!(
        notice.new_starts_at.to_rfc3339(),
        "2031-06-02T20:15:00+00:00"
    );
    assert_eq!(cancelled.event_id, Uuid::parse_str(EVENT_ID).unwrap());
    assert_eq!(cancelled.ticketed_event_id, ticketed_event_id);
}
