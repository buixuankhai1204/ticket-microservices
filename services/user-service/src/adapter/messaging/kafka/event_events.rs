use std::sync::Arc;

use async_trait::async_trait;
use serde::de::DeserializeOwned;

use crate::adapter::messaging::kafka::booking_stars::classify;
use crate::adapter::messaging::kafka::consumer::{HandlerError, Parsed, SagaHandler};
use crate::domain::{EventCancelled, EventRescheduled};
use crate::usecase::{QueueRescheduleEmailsUseCase, WithdrawRescheduleEmailsUseCase};

pub const EVENT_EVENTS_GROUP: &str = "user-service-event-events";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TicketedEventCommand {
    Reschedule(EventRescheduled),
    Cancel(EventCancelled),
}

pub fn parse_event_event(event_type: &str, payload: Option<&[u8]>) -> Parsed<TicketedEventCommand> {
    match event_type {
        "EventRescheduled" => decode(payload, TicketedEventCommand::Reschedule),
        "EventCancelled" => decode(payload, TicketedEventCommand::Cancel),
        _ => Parsed::Skip,
    }
}

fn decode<T: DeserializeOwned>(
    payload: Option<&[u8]>,
    command: fn(T) -> TicketedEventCommand,
) -> Parsed<TicketedEventCommand> {
    let Some(payload) = payload.filter(|bytes| !bytes.is_empty()) else {
        return Parsed::Poison("empty payload".to_string());
    };
    match serde_json::from_slice(payload) {
        Ok(event) => Parsed::Event(command(event)),
        Err(e) => Parsed::Poison(e.to_string()),
    }
}

pub struct EventEventsHandler {
    queue: Arc<QueueRescheduleEmailsUseCase>,
    withdraw: Arc<WithdrawRescheduleEmailsUseCase>,
}

impl EventEventsHandler {
    pub fn new(
        queue: Arc<QueueRescheduleEmailsUseCase>,
        withdraw: Arc<WithdrawRescheduleEmailsUseCase>,
    ) -> Self {
        Self { queue, withdraw }
    }
}

#[async_trait]
impl SagaHandler for EventEventsHandler {
    type Event = TicketedEventCommand;

    fn group_id(&self) -> &str {
        EVENT_EVENTS_GROUP
    }

    fn parse(
        &self,
        event_type: &str,
        _event_id: Option<&str>,
        payload: Option<&[u8]>,
    ) -> Parsed<TicketedEventCommand> {
        parse_event_event(event_type, payload)
    }

    async fn handle(&self, command: &TicketedEventCommand) -> Result<(), HandlerError> {
        match command {
            TicketedEventCommand::Reschedule(event) => {
                let outcome = self.queue.execute(event.clone()).await.map_err(classify)?;
                tracing::info!(?outcome, "event reschedule processed");
            }
            TicketedEventCommand::Cancel(event) => {
                let outcome = self
                    .withdraw
                    .execute(event.clone())
                    .await
                    .map_err(classify)?;
                tracing::info!(?outcome, "event cancellation processed");
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use uuid::Uuid;

    #[test]
    fn other_types_are_skipped_and_a_broken_payload_of_a_handled_type_is_poison() {
        assert!(matches!(
            parse_event_event("EventPublished", None),
            Parsed::Skip
        ));

        let incomplete = json!({
            "event_id": Uuid::new_v4(),
            "ticketed_event_id": Uuid::new_v4()
        })
        .to_string()
        .into_bytes();
        for event_type in ["EventRescheduled", "EventCancelled"] {
            for payload in [None, Some(&b""[..]), Some(b"{not json"), Some(&incomplete)] {
                assert!(
                    matches!(parse_event_event(event_type, payload), Parsed::Poison(_)),
                    "{event_type} {payload:?} should be poison"
                );
            }
        }
    }
}
