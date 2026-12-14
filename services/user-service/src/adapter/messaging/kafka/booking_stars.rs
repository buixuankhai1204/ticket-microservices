use std::sync::Arc;

use async_trait::async_trait;
use serde::Deserialize;
use uuid::Uuid;

use crate::adapter::messaging::kafka::consumer::{HandlerError, Parsed, SagaHandler};
use crate::domain::UserError;
use crate::usecase::{
    BookingStarEvent, EarnStarsUseCase, RedeemStarsInput, RedeemStarsUseCase, RevokeStarsUseCase,
    WithdrawRedemptionInput, WithdrawRedemptionUseCase,
};

pub const BOOKING_STARS_GROUP: &str = "user-service-booking-events";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BookingStarCommand {
    Earn(BookingStarEvent),
    Revoke(BookingStarEvent),
    Redeem(RedeemStarsInput),
    Withdraw(WithdrawRedemptionInput),
}

#[derive(Deserialize)]
struct BookingEventPayload {
    booking_id: Uuid,
    user_id: Uuid,
    ticketed_event_id: Uuid,
}

#[derive(Deserialize)]
struct StarRedemptionPayload {
    booking_id: Uuid,
    user_id: Uuid,
    ticketed_event_id: Uuid,
    stars: i64,
}

#[derive(Deserialize)]
struct StarWithdrawalPayload {
    booking_id: Uuid,
    user_id: Uuid,
    request_id: Uuid,
}

pub fn parse_booking_event(
    event_type: &str,
    event_id: Option<&str>,
    payload: Option<&[u8]>,
) -> Parsed<BookingStarCommand> {
    let revoke = match event_type {
        "BookingConfirmed" => false,
        "BookingCancelled" => true,
        "StarRedemptionRequested" => return parse_redemption(event_id, payload),
        "StarRedemptionWithdrawn" => return parse_withdrawal(event_id, payload),
        _ => return Parsed::Skip,
    };
    let Some(payload) = payload.filter(|bytes| !bytes.is_empty()) else {
        return Parsed::Poison("empty payload".to_string());
    };
    let Some(event_id) = event_id.and_then(|raw| Uuid::parse_str(raw).ok()) else {
        return Parsed::Poison("missing or invalid event_id header".to_string());
    };
    let body: BookingEventPayload = match serde_json::from_slice(payload) {
        Ok(body) => body,
        Err(e) => return Parsed::Poison(e.to_string()),
    };
    let event = BookingStarEvent {
        event_id,
        booking_id: body.booking_id,
        user_id: body.user_id,
        ticketed_event_id: body.ticketed_event_id,
    };
    Parsed::Event(if revoke {
        BookingStarCommand::Revoke(event)
    } else {
        BookingStarCommand::Earn(event)
    })
}

fn parse_redemption(event_id: Option<&str>, payload: Option<&[u8]>) -> Parsed<BookingStarCommand> {
    let Some(payload) = payload.filter(|bytes| !bytes.is_empty()) else {
        return Parsed::Poison("empty payload".to_string());
    };
    let Some(event_id) = event_id.and_then(|raw| Uuid::parse_str(raw).ok()) else {
        return Parsed::Poison("missing or invalid event_id header".to_string());
    };
    let body: StarRedemptionPayload = match serde_json::from_slice(payload) {
        Ok(body) => body,
        Err(e) => return Parsed::Poison(e.to_string()),
    };
    Parsed::Event(BookingStarCommand::Redeem(RedeemStarsInput {
        event_id,
        request_id: event_id,
        booking_id: body.booking_id,
        user_id: body.user_id,
        ticketed_event_id: body.ticketed_event_id,
        stars: body.stars,
    }))
}

fn parse_withdrawal(event_id: Option<&str>, payload: Option<&[u8]>) -> Parsed<BookingStarCommand> {
    let Some(payload) = payload.filter(|bytes| !bytes.is_empty()) else {
        return Parsed::Poison("empty payload".to_string());
    };
    let Some(event_id) = event_id.and_then(|raw| Uuid::parse_str(raw).ok()) else {
        return Parsed::Poison("missing or invalid event_id header".to_string());
    };
    let body: StarWithdrawalPayload = match serde_json::from_slice(payload) {
        Ok(body) => body,
        Err(e) => return Parsed::Poison(e.to_string()),
    };
    Parsed::Event(BookingStarCommand::Withdraw(WithdrawRedemptionInput {
        event_id,
        request_id: body.request_id,
        booking_id: body.booking_id,
        user_id: body.user_id,
    }))
}

fn is_retryable_sqlstate(code: &str) -> bool {
    matches!(
        code,
        "40001"
            | "40P01"
            | "55P03"
            | "55006"
            | "53300"
            | "08000"
            | "08001"
            | "08003"
            | "08004"
            | "08006"
            | "08007"
            | "08P01"
            | "57P01"
            | "57P02"
            | "57P03"
    )
}

pub(super) fn classify(error: UserError) -> HandlerError {
    match error {
        UserError::Repository {
            message,
            sqlstate: Some(code),
        } if !is_retryable_sqlstate(&code) => {
            HandlerError::Permanent(format!("{message} (SQLSTATE {code})"))
        }
        UserError::Repository { message, .. } => HandlerError::Transient(message),
        other => HandlerError::Permanent(other.to_string()),
    }
}

pub struct BookingStarsHandler {
    earn: Arc<EarnStarsUseCase>,
    revoke: Arc<RevokeStarsUseCase>,
    redeem: Arc<RedeemStarsUseCase>,
    withdraw: Arc<WithdrawRedemptionUseCase>,
    group: String,
}

impl BookingStarsHandler {
    pub fn new(
        earn: Arc<EarnStarsUseCase>,
        revoke: Arc<RevokeStarsUseCase>,
        redeem: Arc<RedeemStarsUseCase>,
        withdraw: Arc<WithdrawRedemptionUseCase>,
        group_suffix: &str,
    ) -> Self {
        Self {
            earn,
            revoke,
            redeem,
            withdraw,
            group: format!("{BOOKING_STARS_GROUP}{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for BookingStarsHandler {
    type Event = BookingStarCommand;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn parse(
        &self,
        event_type: &str,
        event_id: Option<&str>,
        payload: Option<&[u8]>,
    ) -> Parsed<BookingStarCommand> {
        parse_booking_event(event_type, event_id, payload)
    }

    async fn handle(&self, command: &BookingStarCommand) -> Result<(), HandlerError> {
        match command {
            BookingStarCommand::Earn(event) => {
                let outcome = self.earn.execute(event.clone()).await.map_err(classify)?;
                tracing::info!(?outcome, "booking star event processed");
            }
            BookingStarCommand::Revoke(event) => {
                let outcome = self.revoke.execute(event.clone()).await.map_err(classify)?;
                tracing::info!(?outcome, "booking star event processed");
            }
            BookingStarCommand::Redeem(input) => {
                let outcome = self.redeem.execute(input.clone()).await.map_err(classify)?;
                tracing::info!(?outcome, "star redemption request processed");
            }
            BookingStarCommand::Withdraw(input) => {
                let outcome = self
                    .withdraw
                    .execute(input.clone())
                    .await
                    .map_err(classify)?;
                tracing::info!(?outcome, "star redemption withdrawal processed");
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const EVENT_ID: &str = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

    fn repository(sqlstate: Option<&str>) -> UserError {
        UserError::Repository {
            message: "boom".to_string(),
            sqlstate: sqlstate.map(str::to_string),
        }
    }

    fn payload(booking_id: Uuid, user_id: Uuid, ticketed_event_id: Uuid) -> Vec<u8> {
        serde_json::to_vec(&json!({
            "event_id": Uuid::new_v4(),
            "booking_id": booking_id,
            "user_id": user_id,
            "ticketed_event_id": ticketed_event_id,
            "seat_ids": [Uuid::new_v4()],
            "reason": "owner_cancelled",
            "occurred_at": "2030-05-01T12:00:00Z"
        }))
        .unwrap()
    }

    #[test]
    fn only_sqlstates_where_the_same_input_could_succeed_later_are_retried() {
        let transient = [
            "40001", "40P01", "55P03", "55006", "53300", "08000", "08001", "08003", "08004",
            "08006", "08007", "08P01", "57P01", "57P02", "57P03",
        ];
        let deterministic = [
            "23505", "23503", "23502", "23514", "22P02", "22001", "42P01", "42703", "0A000", "",
        ];

        for code in transient {
            assert!(
                matches!(
                    classify(repository(Some(code))),
                    HandlerError::Transient(m) if m == "boom"
                ),
                "{code} should be retried"
            );
        }
        for code in deterministic {
            assert!(
                matches!(
                    classify(repository(Some(code))),
                    HandlerError::Permanent(m) if m == format!("boom (SQLSTATE {code})")
                ),
                "{code:?} should be permanent"
            );
        }
        assert!(matches!(
            classify(repository(None)),
            HandlerError::Transient(m) if m == "boom"
        ));
        assert!(matches!(
            classify(UserError::BookingMismatch),
            HandlerError::Permanent(_)
        ));
    }

    #[test]
    fn confirmed_and_cancelled_bookings_parse_into_earn_and_revoke_and_other_types_are_skipped() {
        let (booking, user, event) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        let body = payload(booking, user, event);
        let expected = BookingStarEvent {
            event_id: Uuid::parse_str(EVENT_ID).unwrap(),
            booking_id: booking,
            user_id: user,
            ticketed_event_id: event,
        };

        assert!(matches!(
            parse_booking_event("BookingConfirmed", Some(EVENT_ID), Some(&body)),
            Parsed::Event(BookingStarCommand::Earn(e)) if e == expected
        ));
        assert!(matches!(
            parse_booking_event("BookingCancelled", Some(EVENT_ID), Some(&body)),
            Parsed::Event(BookingStarCommand::Revoke(e)) if e == expected
        ));
        for other in ["BookingRequested", "BookingHeld", "StarsRedeemed"] {
            assert!(
                matches!(parse_booking_event(other, None, None), Parsed::Skip),
                "{other} should be skipped"
            );
        }
    }

    #[test]
    fn a_redemption_request_takes_its_request_id_from_the_event_id_and_bad_ones_are_poison() {
        let (booking, user, event) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        let request = |stars: serde_json::Value| {
            serde_json::to_vec(&json!({
                "event_id": EVENT_ID,
                "booking_id": booking,
                "user_id": user,
                "ticketed_event_id": event,
                "stars": stars,
                "occurred_at": "2030-05-01T12:00:00Z"
            }))
            .unwrap()
        };
        let id = Uuid::parse_str(EVENT_ID).unwrap();

        assert!(matches!(
            parse_booking_event(
                "StarRedemptionRequested",
                Some(EVENT_ID),
                Some(&request(json!(30)))
            ),
            Parsed::Event(BookingStarCommand::Redeem(input)) if input == RedeemStarsInput {
                event_id: id,
                request_id: id,
                booking_id: booking,
                user_id: user,
                ticketed_event_id: event,
                stars: 30,
            }
        ));
        let one = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
        let missing_stars = json!({
            "booking_id": one, "user_id": one, "ticketed_event_id": one
        })
        .to_string()
        .into_bytes();
        let bad_ids = json!({
            "booking_id": "x", "user_id": "y", "ticketed_event_id": "z", "stars": 5
        })
        .to_string()
        .into_bytes();
        let cases: [(Option<&str>, Vec<u8>); 8] = [
            (Some(EVENT_ID), request(json!("30"))),
            (Some(EVENT_ID), request(json!(2.5))),
            (Some(EVENT_ID), request(json!(null))),
            (Some(EVENT_ID), missing_stars),
            (Some(EVENT_ID), bad_ids),
            (Some(EVENT_ID), Vec::new()),
            (None, request(json!(30))),
            (Some("not-a-uuid"), request(json!(30))),
        ];
        for (event_id, body) in cases {
            assert!(
                matches!(
                    parse_booking_event("StarRedemptionRequested", event_id, Some(&body)),
                    Parsed::Poison(_)
                ),
                "{event_id:?} {} should be poison",
                String::from_utf8_lossy(&body)
            );
        }
    }

    #[test]
    fn undeserializable_empty_or_unidentified_messages_of_a_handled_type_are_poison() {
        let good = payload(Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
        let missing_field = br#"{"booking_id":"7c9e6679-7425-40de-944b-e07fc1f90ae7"}"#;

        let cases: [(Option<&str>, Option<&[u8]>); 6] = [
            (Some(EVENT_ID), Some(b"not-json")),
            (Some(EVENT_ID), Some(missing_field)),
            (Some(EVENT_ID), Some(b"")),
            (Some(EVENT_ID), None),
            (None, Some(&good)),
            (Some("not-a-uuid"), Some(&good)),
        ];
        for (event_id, body) in cases {
            for event_type in ["BookingConfirmed", "BookingCancelled"] {
                assert!(
                    matches!(
                        parse_booking_event(event_type, event_id, body),
                        Parsed::Poison(_)
                    ),
                    "{event_type} {event_id:?} {body:?} should be poison"
                );
            }
        }
    }
}
