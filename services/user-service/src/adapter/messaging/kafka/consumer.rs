use std::time::Duration;

use async_trait::async_trait;
use rdkafka::config::ClientConfig;
use rdkafka::consumer::{CommitMode, Consumer, StreamConsumer};
use rdkafka::message::{BorrowedMessage, Header, Headers, Message, OwnedHeaders};
use rdkafka::producer::{FutureProducer, FutureRecord};
use tokio_util::sync::CancellationToken;
use tracing::Instrument;

pub enum HandlerError {
    Transient(String),
    Permanent(String),
}

pub enum Parsed<E> {
    Skip,
    Poison(String),
    Event(E),
}

#[async_trait]
pub trait SagaHandler: Send + Sync + 'static {
    type Event: Send + Sync;

    fn group_id(&self) -> &str;
    fn parse(
        &self,
        event_type: &str,
        event_id: Option<&str>,
        payload: Option<&[u8]>,
    ) -> Parsed<Self::Event>;
    async fn handle(&self, event: &Self::Event) -> Result<(), HandlerError>;
}

enum Resolution {
    Handled,
    DeadLetter(String),
}

struct Stopped;

const SESSION_TIMEOUT_MS: &str = "45000";
const DLQ_MESSAGE_TIMEOUT_MS: &str = "30000";
const INITIAL_BACKOFF: Duration = Duration::from_millis(250);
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
            .set("session.timeout.ms", SESSION_TIMEOUT_MS)
            .set(
                "max.poll.interval.ms",
                max_poll_interval_ms(max_attempts).to_string(),
            )
            .create()?;
        consumer.subscribe(&[topic])?;

        let dlq: FutureProducer = ClientConfig::new()
            .set("bootstrap.servers", brokers)
            .set("message.timeout.ms", DLQ_MESSAGE_TIMEOUT_MS)
            .set("enable.idempotence", "true")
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
                    self.log_stopping();
                    return;
                }
                received = self.consumer.recv() => match received {
                    Ok(msg) => msg,
                    Err(e) => {
                        tracing::error!(err = %e, "kafka recv failed, retrying");
                        tokio::time::sleep(Duration::from_secs(1)).await;
                        continue;
                    }
                },
            };

            let span = self.message_span(&msg);

            let resolution = match self.resolve(&msg, &shutdown).instrument(span.clone()).await {
                Ok(resolution) => resolution,
                Err(Stopped) => {
                    self.log_stopping();
                    return;
                }
            };
            if let Resolution::DeadLetter(reason) = resolution {
                if self
                    .dead_letter(&msg, &reason, &shutdown)
                    .instrument(span.clone())
                    .await
                    .is_err()
                {
                    self.log_stopping();
                    return;
                }
            }

            if let Err(e) = self.consumer.commit_message(&msg, CommitMode::Sync) {
                tracing::error!(parent: &span, err = %e, "offset commit failed; message may be redelivered");
            }
        }
    }

    fn log_stopping(&self) {
        tracing::info!(group = self.handler.group_id(), "kafka consumer stopping");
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

    async fn resolve(
        &self,
        msg: &BorrowedMessage<'_>,
        shutdown: &CancellationToken,
    ) -> Result<Resolution, Stopped> {
        let Some(event_type) = header_str(msg, "event_type").filter(|value| !value.is_empty())
        else {
            tracing::error!("message without an event_type header -> dlq");
            return Ok(Resolution::DeadLetter(
                "parse: missing event_type header".to_string(),
            ));
        };

        let event = match self
            .handler
            .parse(event_type, header_str(msg, "event_id"), msg.payload())
        {
            Parsed::Skip => {
                tracing::debug!(
                    event_type,
                    "event_type not handled by this consumer, skipping"
                );
                return Ok(Resolution::Handled);
            }
            Parsed::Poison(reason) => {
                tracing::error!(%reason, "poison message -> dlq");
                return Ok(Resolution::DeadLetter(format!("parse: {reason}")));
            }
            Parsed::Event(event) => event,
        };

        let mut backoff = INITIAL_BACKOFF;
        for attempt in 1..=self.max_attempts {
            match self.handler.handle(&event).await {
                Ok(()) => return Ok(Resolution::Handled),
                Err(HandlerError::Transient(m)) => {
                    if attempt >= self.max_attempts {
                        tracing::error!(attempts = attempt, err = %m, "max retries exhausted -> dlq");
                        return Ok(Resolution::DeadLetter(format!(
                            "max-retries after {attempt} attempts: {m}"
                        )));
                    }
                    tracing::warn!(attempt, backoff_ms = backoff.as_millis() as u64, err = %m, "transient error, backing off");
                    tokio::select! {
                        _ = shutdown.cancelled() => return Err(Stopped),
                        _ = tokio::time::sleep(backoff) => {}
                    }
                    backoff = (backoff * 2).min(MAX_BACKOFF);
                }
                Err(HandlerError::Permanent(m)) => {
                    tracing::error!(err = %m, "permanent error -> dlq");
                    return Ok(Resolution::DeadLetter(format!("permanent: {m}")));
                }
            }
        }

        Ok(Resolution::Handled)
    }

    async fn dead_letter(
        &self,
        msg: &BorrowedMessage<'_>,
        reason: &str,
        shutdown: &CancellationToken,
    ) -> Result<(), Stopped> {
        loop {
            let sent = tokio::select! {
                _ = shutdown.cancelled() => return Err(Stopped),
                sent = self.send_to_dlq(msg, reason) => sent,
            };
            match sent {
                Ok(()) => return Ok(()),
                Err(e) => {
                    tracing::error!(err = %e, "dead-letter write failed; retrying the write");
                    tokio::select! {
                        _ = shutdown.cancelled() => return Err(Stopped),
                        _ = tokio::time::sleep(Duration::from_secs(1)) => {}
                    }
                }
            }
        }
    }

    async fn send_to_dlq(&self, msg: &BorrowedMessage<'_>, reason: &str) -> Result<(), String> {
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
