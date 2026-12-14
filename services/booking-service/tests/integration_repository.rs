mod common;

use std::sync::Arc;

use booking_service::adapter::repository::postgres::PostgresBookingRepository;
use booking_service::domain::{
    AdminRecord, Booking, BookingError, BookingRequested, BookingStatus, Discount, DiscountStatus,
    DomainEvent, Pagination,
};
use booking_service::platform::port::{BookingRepository, PgTransactor, Transactor};
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use common::{install_outbox_tap, published, TestDb};
use uuid::Uuid;

struct Fixture {
    db: TestDb,
    transactor: Arc<PgTransactor>,
    repo: Arc<PostgresBookingRepository>,
}

async fn fixture() -> Fixture {
    let db = TestDb::migrated().await;
    install_outbox_tap(&db.pool).await;
    Fixture {
        transactor: Arc::new(PgTransactor::new(db.pool.clone())),
        repo: Arc::new(PostgresBookingRepository::new()),
        db,
    }
}

fn seats(count: usize) -> Vec<Uuid> {
    (0..count).map(|_| Uuid::new_v4()).collect()
}

fn booking_at(status: BookingStatus, created_at: DateTime<Utc>) -> Booking {
    Booking::from_persisted(
        Uuid::new_v4(),
        Uuid::new_v4(),
        Uuid::new_v4(),
        seats(1),
        status,
        None,
        None,
        None,
        None,
        AdminRecord::default(),
        created_at,
        created_at,
    )
}

fn ago(minutes: i64) -> DateTime<Utc> {
    Utc::now() - ChronoDuration::minutes(minutes)
}

impl Fixture {
    async fn store(&self, booking: &Booking) {
        let mut tx = self.transactor.begin().await.unwrap();
        self.repo.create(&mut tx, booking).await.unwrap();
        tx.commit().await.unwrap();
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_booking_round_trips_stays_private_to_its_owner_and_keeps_a_status_change() {
    let fx = fixture().await;
    let owner = Uuid::new_v4();
    let mut booking = Booking::request(owner, Uuid::new_v4(), seats(3)).unwrap();
    fx.store(&booking).await;

    let mut tx = fx.transactor.begin().await.unwrap();
    let loaded = fx
        .repo
        .find_by_id_for_user(&mut tx, booking.id, owner)
        .await
        .unwrap();
    let stranger = fx
        .repo
        .find_by_id_for_user(&mut tx, booking.id, Uuid::new_v4())
        .await;
    booking.cancel("seat_unavailable").unwrap();
    fx.repo.update_status(&mut tx, &booking).await.unwrap();
    tx.commit().await.unwrap();
    let mut tx = fx.transactor.begin_read_only().await.unwrap();
    let cancelled = fx
        .repo
        .find_by_id_for_user(&mut tx, booking.id, owner)
        .await
        .unwrap();

    assert_eq!(loaded.seat_ids, booking.seat_ids);
    assert_eq!(loaded.status, BookingStatus::Pending);
    assert_eq!(
        loaded.created_at.timestamp_micros(),
        booking.created_at.timestamp_micros()
    );
    assert!(matches!(stranger, Err(BookingError::NotFound)));
    assert_eq!(cancelled.status, BookingStatus::Cancelled);
    assert_eq!(
        cancelled.failure_reason.as_deref(),
        Some("seat_unavailable")
    );
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_event_is_processed_once_and_a_rolled_back_attempt_is_forgotten() {
    let fx = fixture().await;
    let event_id = Uuid::new_v4();

    let mut abandoned = fx.transactor.begin().await.unwrap();
    assert!(!fx
        .repo
        .mark_processed(&mut abandoned, event_id)
        .await
        .unwrap());
    drop(abandoned);

    let mut first = fx.transactor.begin().await.unwrap();
    let first_time = fx.repo.mark_processed(&mut first, event_id).await.unwrap();
    first.commit().await.unwrap();
    let mut second = fx.transactor.begin().await.unwrap();
    let repeat = fx.repo.mark_processed(&mut second, event_id).await.unwrap();
    second.commit().await.unwrap();

    assert!(!first_time, "the rolled back attempt must not count");
    assert!(repeat, "a committed event id is a duplicate");
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_outbox_event_leaves_the_table_empty_and_only_exists_if_its_transaction_commits() {
    let fx = fixture().await;
    let booking = Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(2)).unwrap();
    let requested = BookingRequested::new(
        booking.id,
        booking.user_id,
        booking.event_id,
        booking.seat_ids.clone(),
        booking.created_at,
    );
    let event = DomainEvent::BookingRequested(requested.clone());

    let mut rolled_back = fx.transactor.begin().await.unwrap();
    fx.repo.create(&mut rolled_back, &booking).await.unwrap();
    fx.repo
        .write_outbox(&mut rolled_back, &event)
        .await
        .unwrap();
    drop(rolled_back);
    assert!(published(&fx.db.pool).await.is_empty());

    let mut tx = fx.transactor.begin().await.unwrap();
    fx.repo.create(&mut tx, &booking).await.unwrap();
    fx.repo.write_outbox(&mut tx, &event).await.unwrap();
    tx.commit().await.unwrap();

    let remaining: i64 = sqlx::query_scalar("SELECT count(*) FROM outbox_events")
        .fetch_one(&fx.db.pool)
        .await
        .unwrap();
    let events = published(&fx.db.pool).await;
    assert_eq!(remaining, 0, "the row is deleted in the same transaction");
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].id, requested.event_id);
    assert_eq!(events[0].aggregate_id, booking.id);
    assert_eq!(events[0].aggregate_type, "booking");
    assert_eq!(events[0].event_type, "BookingRequested");
    assert_eq!(events[0].payload["booking_id"], booking.id.to_string());
    assert_eq!(events[0].payload["seat_ids"].as_array().unwrap().len(), 2);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_reaper_claims_only_stale_pending_bookings_oldest_first_and_skips_locked_ones() {
    let fx = fixture().await;
    let oldest = booking_at(BookingStatus::Pending, ago(180));
    let older = booking_at(BookingStatus::Pending, ago(120));
    let fresh = booking_at(BookingStatus::Pending, ago(0));
    let confirmed = booking_at(BookingStatus::Confirmed, ago(240));
    for booking in [&oldest, &older, &fresh, &confirmed] {
        fx.store(booking).await;
    }

    let mut first = fx.transactor.begin().await.unwrap();
    let mut second = fx.transactor.begin().await.unwrap();
    let mut third = fx.transactor.begin().await.unwrap();
    let claimed_first = fx
        .repo
        .claim_oldest_stale_pending(&mut first, 3600, &[])
        .await;
    let claimed_second = fx
        .repo
        .claim_oldest_stale_pending(&mut second, 3600, &[])
        .await;
    let claimed_third = fx
        .repo
        .claim_oldest_stale_pending(&mut third, 3600, &[])
        .await;

    assert_eq!(claimed_first.unwrap().unwrap().id, oldest.id);
    assert_eq!(claimed_second.unwrap().unwrap().id, older.id);
    assert!(claimed_third.unwrap().is_none());
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn closed_event_claims_go_oldest_first_across_events_and_lock_only_the_row_they_return() {
    let fx = fixture().await;
    let (first_event, second_event) = (Uuid::new_v4(), Uuid::new_v4());
    let stored = [
        (first_event, BookingStatus::Cancelled, 60),
        (Uuid::new_v4(), BookingStatus::Held, 50),
        (first_event, BookingStatus::Confirmed, 40),
        (first_event, BookingStatus::Held, 30),
        (second_event, BookingStatus::Pending, 20),
        (second_event, BookingStatus::Confirmed, 10),
    ]
    .map(|(event, status, minutes)| {
        let mut booking = booking_at(status, ago(minutes));
        booking.event_id = event;
        booking
    });
    for booking in &stored {
        fx.store(booking).await;
    }
    let [_, _, oldest, second, third, newest] = stored.map(|booking| booking.id);
    for event in [first_event, second_event] {
        sqlx::query(
            "INSERT INTO event_closures (event_id, reason, closed_at) VALUES ($1, 'flood', now())",
        )
        .bind(event)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    }

    let mut claims = Vec::new();
    let mut open = Vec::new();
    for _ in 0..3 {
        let mut tx = fx.transactor.begin().await.unwrap();
        let claimed = fx
            .repo
            .claim_open_booking_of_closed_event(&mut tx, &[])
            .await
            .unwrap();
        claims.push(claimed.map(|booking| booking.id));
        open.push(tx);
    }
    let mut tx = fx.transactor.begin().await.unwrap();
    let only_locked_or_excluded = fx
        .repo
        .claim_open_booking_of_closed_event(&mut tx, &[newest])
        .await
        .unwrap();

    assert_eq!(claims, [Some(oldest), Some(second), Some(third)]);
    assert!(only_locked_or_excluded.is_none());
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_quarantine_flag_hides_a_pending_row_from_both_pending_claims_but_no_held_or_confirmed_row(
) {
    let fx = fixture().await;
    let closed_event = Uuid::new_v4();
    let mut stored = [
        (BookingStatus::Pending, 50),
        (BookingStatus::Held, 40),
        (BookingStatus::Confirmed, 30),
    ]
    .map(|(status, minutes)| booking_at(status, ago(minutes)));
    for booking in &mut stored {
        booking.event_id = closed_event;
        fx.store(booking).await;
    }
    let [_, held, confirmed] = stored.map(|booking| booking.id);
    let flagged_stale = booking_at(BookingStatus::Pending, ago(20));
    let stale = booking_at(BookingStatus::Pending, ago(10));
    fx.store(&flagged_stale).await;
    fx.store(&stale).await;
    sqlx::query("UPDATE bookings SET reap_quarantined_at = now() WHERE id <> $1")
        .bind(stale.id)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO event_closures (event_id, reason, closed_at) VALUES ($1, 'flood', now())",
    )
    .bind(closed_event)
    .execute(&fx.db.pool)
    .await
    .unwrap();

    let mut tx = fx.transactor.begin().await.unwrap();
    let mut claimed = Vec::new();
    while let Some(booking) = fx
        .repo
        .claim_open_booking_of_closed_event(&mut tx, &claimed)
        .await
        .unwrap()
    {
        claimed.push(booking.id);
    }
    let claimed_stale = fx
        .repo
        .claim_oldest_stale_pending(&mut tx, 60, &[])
        .await
        .unwrap();

    assert_eq!(claimed, [held, confirmed]);
    assert_eq!(claimed_stale.map(|booking| booking.id), Some(stale.id));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_hold_keeps_counting_toward_the_seat_limit_and_is_claimed_only_once_it_expired() {
    let fx = fixture().await;
    let now = Utc::now();
    let mut booking = Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(3)).unwrap();
    fx.store(&booking).await;
    booking.hold(now, ChronoDuration::minutes(10)).unwrap();
    let mut tx = fx.transactor.begin().await.unwrap();
    fx.repo.update_status(&mut tx, &booking).await.unwrap();
    tx.commit().await.unwrap();

    let mut tx = fx.transactor.begin().await.unwrap();
    let held_seats = fx
        .repo
        .lock_held_seat_count(&mut tx, booking.user_id, booking.event_id)
        .await
        .unwrap();
    let early = fx.repo.claim_oldest_expired_hold(&mut tx, now, &[]).await;
    let due = fx
        .repo
        .claim_oldest_expired_hold(&mut tx, now + ChronoDuration::minutes(11), &[])
        .await
        .unwrap()
        .unwrap();
    let not_overdue = fx.repo.count_stuck(&mut tx, 3600, 60).await.unwrap();

    assert_eq!(held_seats, 3);
    assert!(early.unwrap().is_none());
    assert_eq!(due.id, booking.id);
    assert_eq!(due.status, BookingStatus::Held);
    assert_eq!(
        due.hold_expires_at.map(|at| at.timestamp_micros()),
        booking.hold_expires_at.map(|at| at.timestamp_micros())
    );
    assert_eq!(not_overdue, 0);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn pricing_writes_only_the_price_and_discount_columns_and_every_read_returns_them() {
    let fx = fixture().await;
    let now = Utc::now();
    let pending = Booking::request(Uuid::new_v4(), Uuid::new_v4(), seats(2)).unwrap();
    fx.store(&pending).await;
    let mut held = pending.clone();
    held.hold(now, ChronoDuration::minutes(10)).unwrap();
    held.subtotal_minor = Some(i64::MAX);
    let discount = Discount::request(50).unwrap();
    let request_id = discount.request_id;
    held.request_discount(discount, now).unwrap();
    held.apply_discount(request_id, 25).unwrap();
    let applied = held.discount.clone();
    let (id, owner) = (pending.id, pending.user_id);

    let mut tx = fx.transactor.begin().await.unwrap();
    fx.repo.update_pricing(&mut tx, &held).await.unwrap();
    let priced_only = fx.repo.find_for_update(&mut tx, id).await.unwrap();
    held.subtotal_minor = None;
    held.discount = None;
    fx.repo.update_status(&mut tx, &held).await.unwrap();
    tx.commit().await.unwrap();

    let mut tx = fx.transactor.begin().await.unwrap();
    let by_owner = fx.repo.find_by_id_for_user(&mut tx, id, owner).await;
    let locked_by_owner = fx.repo.find_for_update_by_user(&mut tx, id, owner).await;
    let page = Pagination::new(20, 0).unwrap();
    let (listed, _) = fx.repo.list_for_user(&mut tx, owner, page).await.unwrap();
    let expired = fx
        .repo
        .claim_oldest_expired_hold(&mut tx, now + ChronoDuration::minutes(11), &[])
        .await
        .unwrap()
        .unwrap();

    assert_eq!(priced_only.status, BookingStatus::Pending);
    assert_eq!(priced_only.hold_expires_at, None);
    assert_eq!(priced_only.subtotal_minor, Some(i64::MAX));
    assert_eq!(priced_only.discount, applied);
    for read in [
        by_owner.unwrap(),
        locked_by_owner.unwrap(),
        listed[0].clone(),
        expired.clone(),
    ] {
        assert_eq!(read.status, BookingStatus::Held);
        assert_eq!(read.subtotal_minor, Some(i64::MAX));
        assert_eq!(read.discount, applied);
    }

    let mut repriced = expired;
    repriced.discount = None;
    let rejected = Discount {
        status: DiscountStatus::Rejected,
        reason: Some("tier_limit".to_string()),
        ..Discount::request(30).unwrap()
    };
    for discount in [Some(rejected), None] {
        repriced.discount = discount.clone();
        fx.repo.update_pricing(&mut tx, &repriced).await.unwrap();
        let read = fx.repo.find_for_update(&mut tx, id).await.unwrap();
        assert_eq!(read.discount, discount);
    }
}

const CONCURRENT_INDEXES: [&str; 4] = [
    "bookings_created_at_id_idx",
    "bookings_event_id_created_at_id_idx",
    "bookings_open_event_id_created_at_idx",
    "bookings_open_event_id_idx",
];

async fn index_validity(pool: &sqlx::PgPool) -> Vec<(String, bool)> {
    sqlx::query_as(
        "SELECT c.relname::text, i.indisvalid FROM pg_index i \
         JOIN pg_class c ON c.oid = i.indexrelid \
         WHERE c.relname = ANY($1) ORDER BY c.relname",
    )
    .bind(&CONCURRENT_INDEXES[..])
    .fetch_all(pool)
    .await
    .unwrap()
}

fn all_valid() -> Vec<(String, bool)> {
    CONCURRENT_INDEXES
        .iter()
        .map(|name| (name.to_string(), true))
        .collect()
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn replicas_migrating_one_database_at_once_both_succeed_and_build_every_index_valid() {
    let db = TestDb::empty().await;
    let second = sqlx::postgres::PgPoolOptions::new()
        .max_connections(5)
        .connect(&db.url)
        .await
        .unwrap();

    let (first_run, second_run) = tokio::join!(
        booking_service::app::migrate(&db.pool),
        booking_service::app::migrate(&second)
    );

    first_run.unwrap();
    second_run.unwrap();
    assert_eq!(index_validity(&db.pool).await, all_valid());
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_index_left_invalid_by_a_failed_concurrent_build_is_rebuilt_on_the_next_start() {
    let db = TestDb::migrated().await;
    let event = Uuid::new_v4();
    for _ in 0..2 {
        sqlx::query(
            "INSERT INTO bookings (id, user_id, event_id, seat_ids, status) \
             VALUES ($1, $2, $3, $4, 'held')",
        )
        .bind(Uuid::new_v4())
        .bind(Uuid::new_v4())
        .bind(event)
        .bind(seats(1))
        .execute(&db.pool)
        .await
        .unwrap();
    }
    sqlx::raw_sql("DROP INDEX CONCURRENTLY bookings_open_event_id_idx")
        .execute(&db.pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM _sqlx_migrations WHERE version = 20261210143842")
        .execute(&db.pool)
        .await
        .unwrap();
    let failed_build = sqlx::raw_sql(
        "CREATE UNIQUE INDEX CONCURRENTLY bookings_open_event_id_idx ON bookings (event_id) \
         WHERE status IN ('pending', 'held', 'confirmed')",
    )
    .execute(&db.pool)
    .await;
    assert!(failed_build.is_err());
    assert!(index_validity(&db.pool)
        .await
        .contains(&("bookings_open_event_id_idx".to_string(), false)));

    booking_service::app::migrate(&db.pool).await.unwrap();

    assert_eq!(index_validity(&db.pool).await, all_valid());
    let unique: (bool,) = sqlx::query_as(
        "SELECT i.indisunique FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid \
         WHERE c.relname = 'bookings_open_event_id_idx'",
    )
    .fetch_one(&db.pool)
    .await
    .unwrap();
    assert!(!unique.0);
}
