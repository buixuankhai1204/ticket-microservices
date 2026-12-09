use std::future::Future;
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use rdkafka::admin::{
    AdminClient, AdminOptions, AlterConfig, NewTopic, ResourceSpecifier, TopicReplication,
};
use rdkafka::client::DefaultClientContext;
use rdkafka::config::ClientConfig;
use rdkafka::consumer::{BaseConsumer, Consumer};
use rdkafka::message::{Header, Headers, Message, OwnedHeaders};
use rdkafka::producer::{FutureProducer, FutureRecord};
use rdkafka::util::Timeout;
use rdkafka::{Offset, TopicPartitionList};
use testcontainers_modules::kafka::apache::{Kafka, KAFKA_PORT};
use testcontainers_modules::testcontainers::runners::AsyncRunner;
use testcontainers_modules::testcontainers::ImageExt;
use uuid::Uuid;

static BROKERS: OnceLock<String> = OnceLock::new();

pub fn kafka_brokers() -> &'static str {
    BROKERS.get_or_init(|| {
        if let Ok(brokers) = std::env::var("TEST_KAFKA_BROKERS") {
            return brokers;
        }
        let (sender, receiver) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let runtime = tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
                .expect("runtime for the Kafka container");
            runtime.block_on(async move {
                let node = Kafka::default()
                    .with_env_var("KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS", "0")
                    .start()
                    .await
                    .expect("failed to start the Kafka container (is Docker running?)");
                let port = node.get_host_port_ipv4(KAFKA_PORT).await.unwrap();
                sender.send(format!("127.0.0.1:{port}")).unwrap();
                std::future::pending::<()>().await;
            });
        });
        receiver.recv().expect("the Kafka container did not start")
    })
}

pub fn unique(name: &str) -> String {
    format!("{name}.{}", &Uuid::new_v4().simple().to_string()[..12])
}

fn client_config(brokers: &str) -> ClientConfig {
    let mut config = ClientConfig::new();
    config.set("bootstrap.servers", brokers);
    config
}

pub async fn set_max_message_bytes(brokers: &str, topic: &str, bytes: u32) {
    let admin: AdminClient<DefaultClientContext> = client_config(brokers).create().unwrap();
    let limit = bytes.to_string();
    let results = admin
        .alter_configs(
            &[AlterConfig::new(ResourceSpecifier::Topic(topic)).set("max.message.bytes", &limit)],
            &AdminOptions::new(),
        )
        .await
        .unwrap();
    for result in results {
        result.unwrap_or_else(|(resource, code)| panic!("alter {resource:?}: {code}"));
    }
}

pub async fn create_topic(brokers: &str, topic: &str, max_message_bytes: Option<u32>) {
    let admin: AdminClient<DefaultClientContext> = client_config(brokers).create().unwrap();
    let limit = max_message_bytes.map(|bytes| bytes.to_string());
    let new_topic = NewTopic::new(topic, 1, TopicReplication::Fixed(1));
    let new_topic = match &limit {
        Some(limit) => new_topic.set("max.message.bytes", limit),
        None => new_topic,
    };
    let results = admin
        .create_topics(&[new_topic], &AdminOptions::new())
        .await
        .unwrap();
    for result in results {
        if let Err((topic, code)) = result {
            panic!("could not create topic {topic}: {code}");
        }
    }
    let brokers = brokers.to_string();
    let topic = topic.to_string();
    eventually(
        Duration::from_secs(30),
        "the topic to have a leader",
        || {
            let brokers = brokers.clone();
            let topic = topic.clone();
            async move {
                tokio::task::spawn_blocking(move || {
                    let probe: BaseConsumer = client_config(&brokers)
                        .set("group.id", "topic-probe")
                        .create()
                        .unwrap();
                    let metadata = probe
                        .fetch_metadata(Some(&topic), Duration::from_secs(2))
                        .ok()?;
                    let ready = metadata.topics().first().is_some_and(|t| {
                        t.error().is_none() && t.partitions().iter().all(|p| p.leader() >= 0)
                    });
                    ready.then_some(())
                })
                .await
                .unwrap()
            }
        },
    )
    .await;
}

pub async fn produce(
    brokers: &str,
    topic: &str,
    key: &str,
    payload: Option<&[u8]>,
    headers: &[(&str, &str)],
) {
    let producer: FutureProducer = client_config(brokers).create().unwrap();
    let mut owned = OwnedHeaders::new();
    for (name, value) in headers {
        owned = owned.insert(Header {
            key: name,
            value: Some(*value),
        });
    }
    let mut record = FutureRecord::to(topic).key(key).headers(owned);
    if let Some(payload) = payload {
        record = record.payload(payload);
    }
    producer
        .send(record, Timeout::After(Duration::from_secs(10)))
        .await
        .map_err(|(error, _)| error)
        .unwrap_or_else(|error| panic!("produce to {topic}: {error}"));
}

#[derive(Debug)]
pub struct Record {
    pub key: Vec<u8>,
    pub payload: Vec<u8>,
    pub headers: Vec<(String, String)>,
}

impl Record {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }
}

pub async fn read_all(brokers: &str, topic: &str) -> Vec<Record> {
    let brokers = brokers.to_string();
    let topic = topic.to_string();
    tokio::task::spawn_blocking(move || {
        let consumer: BaseConsumer = client_config(&brokers)
            .set("group.id", Uuid::new_v4().to_string())
            .set("enable.auto.commit", "false")
            .create()
            .unwrap();
        let (_, high) = consumer
            .fetch_watermarks(&topic, 0, Duration::from_secs(10))
            .expect("watermarks");
        let mut assignment = TopicPartitionList::new();
        assignment
            .add_partition_offset(&topic, 0, Offset::Beginning)
            .unwrap();
        consumer.assign(&assignment).unwrap();
        let deadline = Instant::now() + Duration::from_secs(30);
        let mut records = Vec::new();
        while (records.len() as i64) < high && Instant::now() < deadline {
            if let Some(Ok(message)) = consumer.poll(Duration::from_millis(500)) {
                records.push(Record {
                    key: message.key().unwrap_or_default().to_vec(),
                    payload: message.payload().unwrap_or_default().to_vec(),
                    headers: message
                        .headers()
                        .map(|headers| {
                            headers
                                .iter()
                                .map(|h| {
                                    (
                                        h.key.to_string(),
                                        String::from_utf8_lossy(h.value.unwrap_or_default())
                                            .into_owned(),
                                    )
                                })
                                .collect()
                        })
                        .unwrap_or_default(),
                });
            }
        }
        records
    })
    .await
    .unwrap()
}

pub async fn committed_offset(brokers: &str, group: &str, topic: &str) -> i64 {
    let brokers = brokers.to_string();
    let group = group.to_string();
    let topic = topic.to_string();
    tokio::task::spawn_blocking(move || {
        let consumer: BaseConsumer = client_config(&brokers)
            .set("group.id", group)
            .set("enable.auto.commit", "false")
            .create()
            .unwrap();
        let mut partitions = TopicPartitionList::new();
        partitions.add_partition(&topic, 0);
        match consumer.committed_offsets(partitions, Duration::from_secs(5)) {
            Ok(list) => match list.find_partition(&topic, 0).map(|p| p.offset()) {
                Some(Offset::Offset(offset)) => offset,
                _ => -1,
            },
            Err(_) => -1,
        }
    })
    .await
    .unwrap()
}

pub async fn eventually<T, F, Fut>(timeout: Duration, what: &str, mut check: F) -> T
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Option<T>>,
{
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(value) = check().await {
            return value;
        }
        assert!(
            Instant::now() < deadline,
            "timed out after {timeout:?} waiting for {what}"
        );
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
}
