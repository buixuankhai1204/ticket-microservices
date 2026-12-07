use std::future::Future;
use std::time::Duration;

use async_trait::async_trait;
use redis::aio::{ConnectionManager, ConnectionManagerConfig};
use redis::{Client, RedisResult, Script, ScriptInvocation};
use uuid::Uuid;

use crate::domain::{SeatLock, SeatLockError, SeatLockOutcome};

const ACQUIRE: &str = r"
for _, key in ipairs(KEYS) do
    local owner = redis.call('GET', key)
    if owner and owner ~= ARGV[1] then
        return 0
    end
end
for _, key in ipairs(KEYS) do
    redis.call('SET', key, ARGV[1], 'PX', ARGV[2])
end
return 1
";

const EXTEND: &str = r"
for _, key in ipairs(KEYS) do
    if redis.call('GET', key) == ARGV[1] then
        redis.call('PEXPIRE', key, ARGV[2])
    end
end
return 1
";

const RELEASE: &str = r"
for _, key in ipairs(KEYS) do
    if redis.call('GET', key) == ARGV[1] then
        redis.call('DEL', key)
    end
end
return 1
";

pub struct RedisSeatLock {
    connection: ConnectionManager,
    timeout: Duration,
    acquire: Script,
    extend: Script,
    release: Script,
}

impl RedisSeatLock {
    pub fn new(url: &str, timeout: Duration) -> Result<Self, SeatLockError> {
        let client = Client::open(url).map_err(unavailable)?;
        let config = ConnectionManagerConfig::new()
            .set_connection_timeout(Some(timeout))
            .set_response_timeout(Some(timeout))
            .set_number_of_retries(1);
        let connection =
            ConnectionManager::new_lazy_with_config(client, config).map_err(unavailable)?;
        Ok(Self {
            connection,
            timeout,
            acquire: Script::new(ACQUIRE),
            extend: Script::new(EXTEND),
            release: Script::new(RELEASE),
        })
    }

    async fn bounded(
        &self,
        call: impl Future<Output = RedisResult<i64>>,
    ) -> Result<i64, SeatLockError> {
        tokio::time::timeout(self.timeout, call)
            .await
            .map_err(|_| SeatLockError("timed out".to_string()))?
            .map_err(unavailable)
    }

    async fn run(&self, invocation: ScriptInvocation<'_>) -> Result<i64, SeatLockError> {
        let mut connection = self.connection.clone();
        self.bounded(invocation.invoke_async(&mut connection)).await
    }
}

fn unavailable(error: redis::RedisError) -> SeatLockError {
    SeatLockError(error.to_string())
}

fn key(event_id: Uuid, seat_id: Uuid) -> String {
    format!("seat-hold:{{{event_id}}}:{seat_id}")
}

fn owned_by<'a>(
    script: &'a Script,
    event_id: Uuid,
    seat_ids: &[Uuid],
    booking_id: Uuid,
) -> ScriptInvocation<'a> {
    let mut invocation = script.prepare_invoke();
    for seat_id in seat_ids {
        invocation.key(key(event_id, *seat_id));
    }
    invocation.arg(booking_id.to_string());
    invocation
}

fn millis(ttl: Duration) -> u64 {
    u64::try_from(ttl.as_millis()).unwrap_or(u64::MAX).max(1)
}

#[async_trait]
impl SeatLock for RedisSeatLock {
    async fn acquire(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
        ttl: Duration,
    ) -> Result<SeatLockOutcome, SeatLockError> {
        let mut invocation = owned_by(&self.acquire, event_id, seat_ids, booking_id);
        invocation.arg(millis(ttl));
        Ok(match self.run(invocation).await? {
            1 => SeatLockOutcome::Acquired,
            _ => SeatLockOutcome::Taken,
        })
    }

    async fn extend(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
        ttl: Duration,
    ) -> Result<(), SeatLockError> {
        let mut invocation = owned_by(&self.extend, event_id, seat_ids, booking_id);
        invocation.arg(millis(ttl));
        self.run(invocation).await.map(|_| ())
    }

    async fn release(
        &self,
        event_id: Uuid,
        seat_ids: &[Uuid],
        booking_id: Uuid,
    ) -> Result<(), SeatLockError> {
        let invocation = owned_by(&self.release, event_id, seat_ids, booking_id);
        self.run(invocation).await.map(|_| ())
    }
}
