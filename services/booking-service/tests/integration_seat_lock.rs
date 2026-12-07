mod common;

use std::time::{Duration, Instant};

use booking_service::adapter::lock::redis_seat_lock::RedisSeatLock;
use booking_service::domain::{SeatLock, SeatLockOutcome};
use uuid::Uuid;

const TTL: Duration = Duration::from_secs(60);
const SHORT_TTL: Duration = Duration::from_millis(300);

async fn seat_lock() -> RedisSeatLock {
    RedisSeatLock::new(&common::redis_url().await, Duration::from_secs(2)).unwrap()
}

async fn take(lock: &RedisSeatLock, event: Uuid, seats: &[Uuid], by: Uuid) -> SeatLockOutcome {
    lock.acquire(event, seats, by, TTL).await.unwrap()
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_REDIS_URL)"]
async fn a_request_overlapping_a_locked_seat_takes_none_of_its_seats() {
    let lock = seat_lock().await;
    let event = Uuid::new_v4();
    let (taken, free) = (Uuid::new_v4(), Uuid::new_v4());
    let (first, second) = (Uuid::new_v4(), Uuid::new_v4());
    assert_eq!(
        take(&lock, event, &[taken], first).await,
        SeatLockOutcome::Acquired
    );

    let overlapping = take(&lock, event, &[free, taken], second).await;

    assert_eq!(overlapping, SeatLockOutcome::Taken);
    assert_eq!(
        take(&lock, event, &[free], Uuid::new_v4()).await,
        SeatLockOutcome::Acquired
    );
    assert_eq!(
        take(&lock, event, &[taken], first).await,
        SeatLockOutcome::Acquired
    );
    assert_eq!(
        take(&lock, Uuid::new_v4(), &[taken], second).await,
        SeatLockOutcome::Acquired
    );
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_REDIS_URL)"]
async fn only_the_owning_booking_can_extend_or_release_and_a_lapsed_seat_is_free_again() {
    let lock = seat_lock().await;
    let event = Uuid::new_v4();
    let seats = [Uuid::new_v4()];
    let (owner, stranger) = (Uuid::new_v4(), Uuid::new_v4());
    lock.acquire(event, &seats, owner, SHORT_TTL).await.unwrap();

    lock.extend(event, &seats, stranger, TTL).await.unwrap();
    lock.release(event, &seats, stranger).await.unwrap();
    assert_eq!(
        take(&lock, event, &seats, stranger).await,
        SeatLockOutcome::Taken
    );

    tokio::time::sleep(SHORT_TTL * 2).await;
    lock.extend(event, &seats, owner, TTL).await.unwrap();
    assert_eq!(
        take(&lock, event, &seats, stranger).await,
        SeatLockOutcome::Acquired
    );

    lock.release(event, &seats, stranger).await.unwrap();
    lock.acquire(event, &seats, owner, SHORT_TTL).await.unwrap();
    lock.extend(event, &seats, owner, TTL).await.unwrap();
    tokio::time::sleep(SHORT_TTL * 2).await;
    assert_eq!(
        take(&lock, event, &seats, stranger).await,
        SeatLockOutcome::Taken
    );

    lock.release(event, &seats, owner).await.unwrap();
    assert_eq!(
        take(&lock, event, &seats, stranger).await,
        SeatLockOutcome::Acquired
    );
}

#[tokio::test]
#[ignore = "integration tier"]
async fn an_unreachable_redis_is_reported_as_an_error_within_the_timeout() {
    let url = format!("redis://127.0.0.1:{}", common::free_port());
    let lock = RedisSeatLock::new(&url, Duration::from_millis(100)).unwrap();
    let started = Instant::now();

    let outcome = lock
        .acquire(Uuid::new_v4(), &[Uuid::new_v4()], Uuid::new_v4(), TTL)
        .await;

    assert!(outcome.is_err());
    assert!(started.elapsed() < Duration::from_secs(1));
}
