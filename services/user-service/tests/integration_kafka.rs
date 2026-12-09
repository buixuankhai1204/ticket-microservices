mod common;

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use common::kafka::{
    committed_offset, create_topic, eventually, kafka_brokers, produce, read_all,
    set_max_message_bytes, unique, Record,
};
use serde::Deserialize;
use tokio_util::sync::CancellationToken;
use user_service::adapter::messaging::kafka::{HandlerError, Parsed, SagaConsumer, SagaHandler};

#[derive(Debug, Clone, Deserialize)]
struct Probe {
    id: String,
}

struct ProbeHandler {
    brokers: &'static str,
    topic: String,
    group: String,
    transient: bool,
    handled: Arc<Mutex<Vec<String>>>,
    committed_when_handled: Arc<Mutex<Vec<i64>>>,
    attempts: Arc<Mutex<u32>>,
}

#[async_trait]
impl SagaHandler for ProbeHandler {
    type Event = (String, Probe);

    fn group_id(&self) -> &str {
        &self.group
    }

    fn parse(
        &self,
        event_type: &str,
        event_id: Option<&str>,
        payload: Option<&[u8]>,
    ) -> Parsed<(String, Probe)> {
        if event_type != "Probe" {
            return Parsed::Skip;
        }
        let Some(payload) = payload.filter(|bytes| !bytes.is_empty()) else {
            return Parsed::Poison("empty payload".to_string());
        };
        match serde_json::from_slice::<Probe>(payload) {
            Ok(probe) => Parsed::Event((event_id.unwrap_or_default().to_string(), probe)),
            Err(error) => Parsed::Poison(error.to_string()),
        }
    }

    async fn handle(&self, event: &(String, Probe)) -> Result<(), HandlerError> {
        *self.attempts.lock().unwrap() += 1;
        if self.transient {
            return Err(HandlerError::Transient("connection refused".to_string()));
        }
        let committed = committed_offset(self.brokers, &self.group, &self.topic).await;
        self.committed_when_handled.lock().unwrap().push(committed);
        self.handled
            .lock()
            .unwrap()
            .push(format!("{}:{}", event.1.id, event.0));
        Ok(())
    }
}

struct Running {
    brokers: &'static str,
    topic: String,
    group: String,
    handled: Arc<Mutex<Vec<String>>>,
    committed_when_handled: Arc<Mutex<Vec<i64>>>,
    attempts: Arc<Mutex<u32>>,
    shutdown: CancellationToken,
    join: tokio::task::JoinHandle<()>,
}

impl Running {
    async fn start(topic: &str, max_attempts: u32, transient: bool) -> Running {
        let brokers = kafka_brokers();
        let group = unique("it-group");
        let handled = Arc::new(Mutex::new(Vec::new()));
        let committed_when_handled = Arc::new(Mutex::new(Vec::new()));
        let attempts = Arc::new(Mutex::new(0));
        let handler = ProbeHandler {
            brokers,
            topic: topic.to_string(),
            group: group.clone(),
            transient,
            handled: handled.clone(),
            committed_when_handled: committed_when_handled.clone(),
            attempts: attempts.clone(),
        };
        let consumer =
            SagaConsumer::new(brokers, topic, max_attempts, handler).expect("create consumer");
        let shutdown = CancellationToken::new();
        let join = tokio::spawn(consumer.run(shutdown.clone()));
        Running {
            brokers,
            topic: topic.to_string(),
            group,
            handled,
            committed_when_handled,
            attempts,
            shutdown,
            join,
        }
    }

    async fn produce(&self, key: &str, payload: Option<&[u8]>, headers: &[(&str, &str)]) {
        produce(self.brokers, &self.topic, key, payload, headers).await;
    }

    async fn committed(&self) -> i64 {
        committed_offset(self.brokers, &self.group, &self.topic).await
    }

    async fn wait_for_commit(&self, offset: i64) {
        eventually(
            Duration::from_secs(60),
            &format!("offset {offset} to be committed"),
            || async { (self.committed().await == offset).then_some(()) },
        )
        .await;
    }

    async fn dead_letters(&self) -> Vec<Record> {
        read_all(self.brokers, &format!("{}.dlq", self.topic)).await
    }

    fn handled(&self) -> Vec<String> {
        self.handled.lock().unwrap().clone()
    }

    async fn stop(self) {
        self.shutdown.cancel();
        let _ = self.join.await;
    }
}

async fn topic_with_dlq() -> String {
    let topic = unique("it.booking.events");
    create_topic(kafka_brokers(), &topic, None).await;
    create_topic(kafka_brokers(), &format!("{topic}.dlq"), None).await;
    topic
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_KAFKA_BROKERS)"]
async fn an_event_is_handled_before_its_offset_is_committed_and_another_type_is_skipped() {
    let topic = topic_with_dlq().await;
    let consumer = Running::start(&topic, 3, false).await;

    consumer
        .produce(
            "k0",
            Some(br#"{"id":"other"}"#),
            &[("event_type", "SomethingElse")],
        )
        .await;
    consumer
        .produce(
            "k1",
            Some(br#"{"id":"e1"}"#),
            &[("event_type", "Probe"), ("event_id", "evt-1")],
        )
        .await;

    consumer.wait_for_commit(2).await;
    assert_eq!(consumer.handled(), ["e1:evt-1"]);
    assert_eq!(
        *consumer.committed_when_handled.lock().unwrap(),
        [1],
        "offset 0 was committed after being skipped, offset 1 not yet when it was handled"
    );
    assert!(consumer.dead_letters().await.is_empty());
    consumer.stop().await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_KAFKA_BROKERS)"]
async fn poison_empty_and_untyped_messages_are_dead_lettered_with_their_origin_and_the_next_one_gets_through(
) {
    let topic = topic_with_dlq().await;
    let consumer = Running::start(&topic, 3, false).await;
    let typed = [("event_type", "Probe"), ("event_id", "evt-p")];

    consumer.produce("poison", Some(b"not-json"), &typed).await;
    consumer.produce("empty", None, &typed).await;
    consumer
        .produce("untyped", Some(br#"{"id":"untyped"}"#), &[])
        .await;
    consumer
        .produce("good", Some(br#"{"id":"good"}"#), &typed)
        .await;

    consumer.wait_for_commit(4).await;
    let dead = consumer.dead_letters().await;
    assert_eq!(dead.len(), 3);

    assert_eq!(dead[0].key, b"poison");
    assert_eq!(dead[0].payload, b"not-json");
    assert_eq!(dead[0].header("event_type"), Some("Probe"));
    assert_eq!(dead[0].header("event_id"), Some("evt-p"));
    assert!(dead[0]
        .header("x-dlq-reason")
        .unwrap()
        .starts_with("parse:"));
    assert_eq!(
        dead[0].header("x-dlq-source-topic"),
        Some(consumer.topic.as_str())
    );
    assert_eq!(dead[0].header("x-dlq-source-partition"), Some("0"));
    assert_eq!(dead[0].header("x-dlq-source-offset"), Some("0"));

    assert_eq!(dead[1].key, b"empty");
    assert_eq!(dead[1].header("x-dlq-reason"), Some("parse: empty payload"));
    assert_eq!(dead[1].header("x-dlq-source-offset"), Some("1"));

    assert_eq!(dead[2].key, b"untyped");
    assert_eq!(
        dead[2].header("x-dlq-reason"),
        Some("parse: missing event_type header")
    );
    assert_eq!(dead[2].header("x-dlq-source-offset"), Some("2"));

    assert_eq!(consumer.handled(), ["good:evt-p"]);
    consumer.stop().await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_KAFKA_BROKERS)"]
async fn no_message_is_committed_past_one_whose_dead_letter_write_keeps_failing() {
    let brokers = kafka_brokers();
    let topic = unique("it.booking.events");
    let dlq = format!("{topic}.dlq");
    create_topic(brokers, &topic, None).await;
    create_topic(brokers, &dlq, Some(2_000)).await;
    let oversized_poison = vec![b'x'; 5_000];
    let consumer = Running::start(&topic, 3, false).await;
    let typed = [("event_type", "Probe"), ("event_id", "evt-g")];
    consumer
        .produce("first", Some(br#"{"id":"first"}"#), &typed)
        .await;
    consumer
        .produce("poison", Some(&oversized_poison), &typed)
        .await;
    consumer
        .produce("good", Some(br#"{"id":"good"}"#), &typed)
        .await;
    consumer.wait_for_commit(1).await;

    let window = Instant::now() + Duration::from_secs(6);
    while Instant::now() < window {
        let committed = consumer.committed().await;
        assert_eq!(
            committed, 1,
            "offset {committed} was committed while the poison message at offset 1 could not be dead-lettered"
        );
        assert_eq!(
            consumer.handled(),
            ["first:evt-g"],
            "the consumer moved past the poison message"
        );
        tokio::time::sleep(Duration::from_millis(500)).await;
    }

    set_max_message_bytes(brokers, &dlq, 1_048_576).await;

    consumer.wait_for_commit(3).await;
    let dead = consumer.dead_letters().await;
    assert_eq!(dead.len(), 1);
    assert_eq!(dead[0].key, b"poison");
    assert_eq!(dead[0].header("x-dlq-source-offset"), Some("1"));
    assert_eq!(consumer.handled(), ["first:evt-g", "good:evt-g"]);
    consumer.stop().await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
#[ignore = "requires Docker (or TEST_KAFKA_BROKERS)"]
async fn shutting_down_during_a_retry_backoff_stops_at_once_and_leaves_the_message_uncommitted() {
    let topic = topic_with_dlq().await;
    let consumer = Running::start(&topic, 20, true).await;
    consumer
        .produce("k1", Some(br#"{"id":"e1"}"#), &[("event_type", "Probe")])
        .await;
    eventually(Duration::from_secs(60), "the sixth attempt", || async {
        (*consumer.attempts.lock().unwrap() >= 6).then_some(())
    })
    .await;

    consumer.shutdown.cancel();
    tokio::time::timeout(Duration::from_secs(3), consumer.join)
        .await
        .expect("the consumer should stop without waiting out its 8 s backoff")
        .expect("consumer task");

    assert!(committed_offset(consumer.brokers, &consumer.group, &consumer.topic).await <= 0);
    assert!(
        read_all(consumer.brokers, &format!("{}.dlq", consumer.topic))
            .await
            .is_empty()
    );
}
