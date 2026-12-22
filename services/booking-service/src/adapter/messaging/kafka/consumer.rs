use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use rdkafka::config::ClientConfig;
use rdkafka::consumer::{CommitMode, Consumer, StreamConsumer};
use rdkafka::message::{BorrowedMessage, Header, Headers, Message, OwnedHeaders};
use rdkafka::producer::{FutureProducer, FutureRecord};
use serde::de::DeserializeOwned;
use tokio_util::sync::CancellationToken;
use tracing::Instrument;

use crate::domain::{
    BookingError, EventCancelled, PaymentSucceeded, SeatReservationFailed, SeatReserved,
    StarRedemptionRejected, StarsRedeemed,
};
use crate::usecase::{
    ApplyDiscountUseCase, CancelBookingUseCase, ConfirmFromPaymentUseCase, HoldBookingUseCase,
    RecordEventClosureUseCase, RejectDiscountUseCase,
};

pub enum HandlerError {
    Transient(String),
    Permanent(String),
}

/// Transient at the database level: the same statement against the same input
/// could succeed on a later attempt. Everything else (constraint/data/schema
/// errors) is deterministic -- retrying only burns the backoff ladder before an
/// inevitable DLQ, so those go straight there instead. Mirrors the SQLSTATE
/// classification event-service/analytics-service apply in their `isRetryable`.
fn is_retryable_sqlstate(code: &str) -> bool {
    matches!(
        code,
        "40001" // serialization_failure
            | "40P01" // deadlock_detected
            | "55P03" // lock_not_available
            | "55006" // object_in_use
            | "53300" // too_many_connections
            | "08000" // connection_exception
            | "08001" // sqlclient_unable_to_establish_sqlconnection
            | "08003" // connection_does_not_exist
            | "08004" // sqlserver_rejected_establishment_of_sqlconnection
            | "08006" // connection_failure
            | "08007" // transaction_resolution_unknown
            | "08P01" // protocol_violation
            | "57P01" // admin_shutdown
            | "57P02" // crash_shutdown
            | "57P03" // cannot_connect_now
    )
}

/// Maps a use case's `BookingError` to the consumer's retry/DLQ decision. A
/// `Repository` error with a non-retryable SQLSTATE (a constraint/data/schema
/// violation) is permanent even though it came from the repository layer; a
/// `Repository` error with no SQLSTATE at all (pool timeout, broken
/// connection -- not a database-level error) is treated as transient, same as
/// a retryable SQLSTATE. Every other variant (`NotFound`, `AlreadyTerminal`,
/// `InvalidStatus`, ...) is a permanent domain rejection.
fn classify(e: BookingError) -> HandlerError {
    match e {
        BookingError::Repository {
            message,
            sqlstate: Some(code),
        } if !is_retryable_sqlstate(&code) => {
            HandlerError::Permanent(format!("{message} (SQLSTATE {code})"))
        }
        BookingError::Repository { message, .. } => HandlerError::Transient(message),
        other => HandlerError::Permanent(other.to_string()),
    }
}

#[async_trait]
pub trait SagaHandler: Send + Sync + 'static {
    type Event: DeserializeOwned + Send + Sync;

    fn group_id(&self) -> &str;
    fn event_type(&self) -> &str;
    async fn handle(&self, ev: &Self::Event) -> Result<bool, HandlerError>;
}

const MAX_BACKOFF: Duration = Duration::from_secs(30);

fn max_poll_interval_ms(max_attempts: u32) -> u64 {
    (u64::from(max_attempts) + 1)
        .saturating_mul(60_000)
        .clamp(300_000, 86_400_000)
}

pub struct SagaConsumer<H: SagaHandler> {
    consumer: StreamConsumer,
    dlq: FutureProducer,
    dlq_topic: String,
    handler: H,
    max_attempts: u32,
}

impl<H: SagaHandler> SagaConsumer<H> {
    pub fn new(
        brokers: &str,
        topic: &str,
        max_attempts: u32,
        handler: H,
    ) -> Result<Self, rdkafka::error::KafkaError> {
        let consumer: StreamConsumer = ClientConfig::new()
            .set("bootstrap.servers", brokers)
            .set("group.id", handler.group_id())
            .set("enable.auto.commit", "false")
            .set("auto.offset.reset", "earliest")
            .set(
                "max.poll.interval.ms",
                max_poll_interval_ms(max_attempts).to_string(),
            )
            .create()?;
        consumer.subscribe(&[topic])?;

        let dlq: FutureProducer = ClientConfig::new()
            .set("bootstrap.servers", brokers)
            .create()?;

        Ok(Self {
            consumer,
            dlq,
            dlq_topic: format!("{topic}.dlq"),
            handler,
            max_attempts: max_attempts.max(1),
        })
    }

    pub async fn run(self, shutdown: CancellationToken) {
        tracing::info!(
            group = self.handler.group_id(),
            max_attempts = self.max_attempts,
            "kafka consumer started"
        );

        loop {
            let msg = tokio::select! {
                _ = shutdown.cancelled() => {
                    tracing::info!(group = self.handler.group_id(), "kafka consumer stopping");
                    return;
                }
                res = self.consumer.recv() => match res {
                    Ok(m) => m,
                    Err(e) => {
                        tracing::error!(err = %e, "kafka recv failed, retrying");
                        tokio::time::sleep(Duration::from_secs(1)).await;
                        continue;
                    }
                },
            };

            let span = self.message_span(&msg);

            loop {
                match self.process(&msg, &shutdown).instrument(span.clone()).await {
                    Ok(()) => break,
                    Err(_) if shutdown.is_cancelled() => {
                        tracing::info!(group = self.handler.group_id(), "kafka consumer stopping");
                        return;
                    }
                    Err(e) => {
                        tracing::error!(parent: &span, err = %e, "message not processed; retrying in place");
                        tokio::select! {
                            _ = shutdown.cancelled() => {
                                tracing::info!(group = self.handler.group_id(), "kafka consumer stopping");
                                return;
                            }
                            _ = tokio::time::sleep(Duration::from_secs(1)) => {}
                        }
                    }
                }
            }

            if let Err(e) = self.consumer.commit_message(&msg, CommitMode::Sync) {
                tracing::error!(parent: &span, err = %e, "offset commit failed; message may be redelivered");
            }
        }
    }

    fn message_span(&self, msg: &BorrowedMessage<'_>) -> tracing::Span {
        tracing::info_span!(
            "consume",
            group = self.handler.group_id(),
            topic = msg.topic(),
            partition = msg.partition(),
            offset = msg.offset(),
            event_id = header_str(msg, "event_id").unwrap_or(""),
            aggregate_id = msg
                .key()
                .and_then(|key| std::str::from_utf8(key).ok())
                .unwrap_or(""),
        )
    }

    async fn process(
        &self,
        msg: &BorrowedMessage<'_>,
        shutdown: &CancellationToken,
    ) -> Result<(), String> {
        let Some(event_type) = header_str(msg, "event_type").filter(|value| !value.is_empty())
        else {
            tracing::error!("message without an event_type header -> dlq");
            return self.to_dlq(msg, "parse: missing event_type header").await;
        };
        if event_type != self.handler.event_type() {
            tracing::info!(
                event_type,
                "event_type not handled by this consumer, skipping"
            );
            return Ok(());
        }

        let Some(payload) = msg.payload() else {
            tracing::error!("empty payload -> dlq");
            return self.to_dlq(msg, "parse: empty payload").await;
        };
        let ev: H::Event = match serde_json::from_slice(payload) {
            Ok(ev) => ev,
            Err(e) => {
                tracing::error!(err = %e, "undeserializable message -> dlq");
                return self.to_dlq(msg, &format!("parse: {e}")).await;
            }
        };

        let mut backoff = Duration::from_millis(250);
        for attempt in 1..=self.max_attempts {
            match self.handler.handle(&ev).await {
                Ok(already) => {
                    if already {
                        tracing::info!("duplicate event skipped");
                    } else {
                        tracing::info!("saga event processed");
                    }
                    return Ok(());
                }
                Err(HandlerError::Transient(m)) => {
                    if attempt >= self.max_attempts {
                        tracing::error!(attempts = attempt, err = %m, "max retries exhausted -> dlq");
                        return self
                            .to_dlq(msg, &format!("max-retries after {attempt} attempts: {m}"))
                            .await;
                    }
                    tracing::warn!(attempt, backoff_ms = backoff.as_millis() as u64, err = %m, "transient error, backing off");
                    tokio::select! {
                        _ = shutdown.cancelled() => return Err("shutting down".to_string()),
                        _ = tokio::time::sleep(backoff) => {}
                    }
                    backoff = (backoff * 2).min(MAX_BACKOFF);
                }
                Err(HandlerError::Permanent(m)) => {
                    tracing::error!(err = %m, "permanent error -> dlq");
                    return self.to_dlq(msg, &format!("permanent: {m}")).await;
                }
            }
        }

        Ok(())
    }

    async fn to_dlq(&self, msg: &BorrowedMessage<'_>, reason: &str) -> Result<(), String> {
        let partition = msg.partition().to_string();
        let offset = msg.offset().to_string();
        let mut original = OwnedHeaders::new();
        if let Some(headers) = msg.headers() {
            for header in headers.iter() {
                if !header.key.starts_with("x-dlq-") {
                    original = original.insert(header);
                }
            }
        }
        let headers = original
            .insert(Header {
                key: "x-dlq-reason",
                value: Some(reason),
            })
            .insert(Header {
                key: "x-dlq-source-topic",
                value: Some(msg.topic()),
            })
            .insert(Header {
                key: "x-dlq-source-partition",
                value: Some(partition.as_str()),
            })
            .insert(Header {
                key: "x-dlq-source-offset",
                value: Some(offset.as_str()),
            });

        let key: &[u8] = msg.key().unwrap_or(&[]);
        let payload: &[u8] = msg.payload().unwrap_or(&[]);
        let record = FutureRecord::to(&self.dlq_topic)
            .key(key)
            .payload(payload)
            .headers(headers);

        self.dlq
            .send(record, Duration::from_secs(5))
            .await
            .map_err(|(e, _)| format!("dlq send: {e}"))?;

        tracing::error!(reason, topic = %self.dlq_topic, "message dead-lettered");
        Ok(())
    }
}

fn header_str<'a>(msg: &'a BorrowedMessage<'a>, key: &str) -> Option<&'a str> {
    msg.headers()?
        .iter()
        .find(|h| h.key == key)?
        .value
        .and_then(|v| std::str::from_utf8(v).ok())
}

pub struct HoldBookingHandler {
    use_case: Arc<HoldBookingUseCase>,
    group: String,
}

impl HoldBookingHandler {
    pub fn new(use_case: Arc<HoldBookingUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-SeatReserved{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for HoldBookingHandler {
    type Event = SeatReserved;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "SeatReserved"
    }

    async fn handle(&self, ev: &SeatReserved) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

pub struct CancelBookingHandler {
    use_case: Arc<CancelBookingUseCase>,
    group: String,
}

impl CancelBookingHandler {
    pub fn new(use_case: Arc<CancelBookingUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-SeatReservationFailed{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for CancelBookingHandler {
    type Event = SeatReservationFailed;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "SeatReservationFailed"
    }

    async fn handle(&self, ev: &SeatReservationFailed) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

pub struct ApplyDiscountHandler {
    use_case: Arc<ApplyDiscountUseCase>,
    group: String,
}

impl ApplyDiscountHandler {
    pub fn new(use_case: Arc<ApplyDiscountUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-StarsRedeemed{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for ApplyDiscountHandler {
    type Event = StarsRedeemed;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "StarsRedeemed"
    }

    async fn handle(&self, ev: &StarsRedeemed) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

pub struct RejectDiscountHandler {
    use_case: Arc<RejectDiscountUseCase>,
    group: String,
}

impl RejectDiscountHandler {
    pub fn new(use_case: Arc<RejectDiscountUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-StarRedemptionRejected{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for RejectDiscountHandler {
    type Event = StarRedemptionRejected;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "StarRedemptionRejected"
    }

    async fn handle(&self, ev: &StarRedemptionRejected) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

pub struct EventCancelledHandler {
    use_case: Arc<RecordEventClosureUseCase>,
    group: String,
}

impl EventCancelledHandler {
    pub fn new(use_case: Arc<RecordEventClosureUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-EventCancelled{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for EventCancelledHandler {
    type Event = EventCancelled;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "EventCancelled"
    }

    async fn handle(&self, ev: &EventCancelled) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

pub struct PaymentSucceededHandler {
    use_case: Arc<ConfirmFromPaymentUseCase>,
    group: String,
}

impl PaymentSucceededHandler {
    pub fn new(use_case: Arc<ConfirmFromPaymentUseCase>, group_suffix: &str) -> Self {
        Self {
            use_case,
            group: format!("booking-service-PaymentSucceeded{group_suffix}"),
        }
    }
}

#[async_trait]
impl SagaHandler for PaymentSucceededHandler {
    type Event = PaymentSucceeded;

    fn group_id(&self) -> &str {
        &self.group
    }

    fn event_type(&self) -> &str {
        "PaymentSucceeded"
    }

    async fn handle(&self, ev: &PaymentSucceeded) -> Result<bool, HandlerError> {
        self.use_case.execute(ev).await.map_err(classify)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repository(sqlstate: Option<&str>) -> BookingError {
        BookingError::Repository {
            message: "boom".to_string(),
            sqlstate: sqlstate.map(str::to_string),
        }
    }

    #[test]
    fn only_sqlstates_where_the_same_input_could_succeed_later_are_retryable() {
        let transient = [
            "40001", "40P01", "55P03", "55006", "53300", "08000", "08001", "08003", "08004",
            "08006", "08007", "08P01", "57P01", "57P02", "57P03",
        ];
        let deterministic = [
            "23505", "23503", "23502", "23514", "22P02", "22001", "42P01", "42703", "42601",
            "0A000", "",
        ];

        for code in transient {
            assert!(is_retryable_sqlstate(code), "{code} should be retried");
        }
        for code in deterministic {
            assert!(!is_retryable_sqlstate(code), "{code:?} should be permanent");
        }
    }

    #[test]
    fn repository_errors_are_classified_by_sqlstate_and_domain_rejections_are_permanent() {
        assert!(matches!(
            classify(repository(Some("40001"))),
            HandlerError::Transient(m) if m == "boom"
        ));
        assert!(matches!(
            classify(repository(None)),
            HandlerError::Transient(m) if m == "boom"
        ));
        assert!(matches!(
            classify(repository(Some("23505"))),
            HandlerError::Permanent(m) if m == "boom (SQLSTATE 23505)"
        ));
        assert!(matches!(
            classify(BookingError::NotFound),
            HandlerError::Permanent(m) if m == "booking not found"
        ));
        assert!(matches!(
            classify(BookingError::AlreadyTerminal),
            HandlerError::Permanent(_)
        ));
        assert!(matches!(
            classify(BookingError::AnswerForAnotherUser),
            HandlerError::Permanent(m) if m == "the answer names another user than the booking owner"
        ));
        assert!(matches!(
            classify(BookingError::InvalidDiscountPercent(5_000_000_000)),
            HandlerError::Permanent(m) if m == "discount percent 5000000000 is outside 0 to 100"
        ));
    }
}
