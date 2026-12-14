mod common;

use std::sync::Arc;

use chrono::{Duration, NaiveDate, Utc};
use common::{new_database, outbox_rows, published_events, TestDb};
use user_service::adapter::repository::email_notification_postgres::PostgresEmailNotificationRepository;
use user_service::adapter::repository::membership_postgres::PostgresMembershipRepository;
use user_service::adapter::repository::postgres::PostgresUserRepository;
use user_service::adapter::repository::renewal_attempt_postgres::PostgresRenewalAttemptRepository;
use user_service::adapter::repository::subscription_postgres::PostgresSubscriptionRepository;
use user_service::domain::{
    BillingInterval, DomainEvent, Membership, Pagination, RedemptionRejection, RejectionReason,
    RenewalAttempt, RenewalAttemptStatus, RescheduleNotice, StarRedemption, StarRedemptionRejected,
    StarRedemptionStatus, StarTransactionKind, StarsRedeemed, Subscription, SubscriptionCanceled,
    SubscriptionStatus, User, UserCreated, UserError, UserLoggedIn, MAX_EMAIL_ATTEMPTS,
};
use user_service::platform::port::{
    EmailNotificationRepository, MembershipRepository, PgTransactor, RenewalAttemptRepository,
    SubscriptionRepository, Transactor, UserRepository,
};
use user_service::usecase::{BookingStarEvent, EarnStarsUseCase, RevokeStarsUseCase, StarOutcome};
use uuid::Uuid;

struct Fixture {
    db: TestDb,
    transactor: PgTransactor,
    users: PostgresUserRepository,
    subscriptions: PostgresSubscriptionRepository,
    attempts: PostgresRenewalAttemptRepository,
}

async fn fixture() -> Fixture {
    let db = new_database().await;
    Fixture {
        transactor: PgTransactor::new(db.pool.clone()),
        users: PostgresUserRepository::new(),
        subscriptions: PostgresSubscriptionRepository::new(),
        attempts: PostgresRenewalAttemptRepository::new(),
        db,
    }
}

fn date(year: i32, month: u32, day: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(year, month, day).unwrap()
}

impl Fixture {
    async fn user(&self, email: &str) -> User {
        let user = User::new(email.to_string(), "phc-hash".to_string()).unwrap();
        let mut tx = self.transactor.begin().await.unwrap();
        self.users.create(&mut tx, &user).await.unwrap();
        tx.commit().await.unwrap();
        user
    }

    async fn subscription(
        &self,
        user_id: Uuid,
        status: SubscriptionStatus,
        current_period_end: NaiveDate,
    ) -> Subscription {
        let now = Utc::now();
        let subscription = Subscription {
            id: Uuid::new_v4(),
            user_id,
            plan_id: "pro".to_string(),
            status,
            current_period_end,
            billing_interval: BillingInterval::Month,
            price_minor: 1999,
            currency: "USD".to_string(),
            payment_method_id: "pm_1".to_string(),
            created_at: now,
            updated_at: now,
        };
        let mut tx = self.transactor.begin().await.unwrap();
        self.subscriptions
            .create(&mut tx, &subscription)
            .await
            .unwrap();
        tx.commit().await.unwrap();
        subscription
    }

    async fn attempts_of(&self, subscription_id: Uuid) -> Vec<RenewalAttempt> {
        let periods = sqlx::query_scalar::<_, NaiveDate>(
            "SELECT period_end FROM renewal_attempts WHERE subscription_id = $1 ORDER BY period_end",
        )
        .bind(subscription_id)
        .fetch_all(&self.db.pool)
        .await
        .unwrap();
        let mut tx = self.transactor.begin().await.unwrap();
        let mut found = Vec::new();
        for period_end in periods {
            found.push(
                self.attempts
                    .find_for_period_for_update(&mut tx, subscription_id, period_end)
                    .await
                    .unwrap()
                    .unwrap(),
            );
        }
        tx.rollback().await.unwrap();
        found
    }

    async fn attempt(
        &self,
        subscription: &Subscription,
        status: RenewalAttemptStatus,
        next_attempt_at: chrono::DateTime<Utc>,
    ) -> RenewalAttempt {
        let mut attempt = RenewalAttempt::queued_now(
            subscription.id,
            subscription.current_period_end,
            Utc::now(),
        );
        attempt.status = status;
        attempt.next_attempt_at = next_attempt_at;
        let mut tx = self.transactor.begin().await.unwrap();
        self.attempts.create(&mut tx, &attempt).await.unwrap();
        tx.commit().await.unwrap();
        attempt
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_created_user_is_found_by_id_and_email_and_its_events_pass_through_the_outbox() {
    let fx = fixture().await;
    let mut ada = User::new("ada@example.com".to_string(), "phc-hash".to_string()).unwrap();
    ada.record_event(DomainEvent::UserCreated(UserCreated::new(
        ada.id,
        ada.email.clone(),
        ada.created_at,
    )));

    let mut tx = fx.transactor.begin().await.unwrap();
    fx.users.create(&mut tx, &ada).await.unwrap();
    let logged_in =
        DomainEvent::UserLoggedIn(UserLoggedIn::new(ada.id, ada.email.clone(), Utc::now()));
    fx.users.write_outbox(&mut tx, &logged_in).await.unwrap();
    tx.commit().await.unwrap();

    let mut tx = fx.transactor.begin_read_only().await.unwrap();
    let by_id = fx.users.find_by_id(&mut tx, ada.id).await.unwrap();
    let by_email = fx
        .users
        .find_by_email(&mut tx, "ada@example.com")
        .await
        .unwrap();
    assert_eq!(by_id.email, "ada@example.com");
    assert_eq!(by_id.password_hash, "phc-hash");
    assert_eq!(by_email.map(|u| u.id), Some(ada.id));
    assert!(fx
        .users
        .find_by_email(&mut tx, "nobody@example.com")
        .await
        .unwrap()
        .is_none());
    assert!(matches!(
        fx.users.find_by_id(&mut tx, Uuid::new_v4()).await,
        Err(UserError::NotFound)
    ));
    tx.commit().await.unwrap();

    let events = published_events(&fx.db.pool).await;
    let types: Vec<_> = events.iter().map(|e| e.event_type.as_str()).collect();
    assert_eq!(types, ["UserCreated", "UserLoggedIn"]);
    assert!(events
        .iter()
        .all(|e| e.aggregate_type == "user" && e.aggregate_id == ada.id));
    assert_eq!(events[0].payload["email"], "ada@example.com");
    assert_eq!(events[0].payload["user_id"], ada.id.to_string());
    assert_eq!(events[1].payload["event_id"], events[1].id.to_string());
    assert_eq!(outbox_rows(&fx.db.pool).await, 0);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_subscription_event_passes_through_the_outbox_without_staying_in_it() {
    let fx = fixture().await;
    let subscription_id = Uuid::new_v4();
    let canceled = DomainEvent::SubscriptionCanceled(SubscriptionCanceled {
        event_id: Uuid::new_v4(),
        subscription_id,
        user_id: Uuid::new_v4(),
        plan_id: "pro".to_string(),
        renewal_attempt_id: Uuid::new_v4(),
        period_end: date(2031, 3, 31),
        reason: "dunning_exhausted".to_string(),
        dunning_attempts: 4,
        canceled_at: Utc::now(),
    });

    let mut tx = fx.transactor.begin().await.unwrap();
    fx.subscriptions
        .write_outbox(&mut tx, &canceled)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    let events = published_events(&fx.db.pool).await;
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].id, canceled.event_id());
    assert_eq!(events[0].event_type, "SubscriptionCanceled");
    assert_eq!(events[0].aggregate_type, "subscription");
    assert_eq!(events[0].aggregate_id, subscription_id);
    assert_eq!(outbox_rows(&fx.db.pool).await, 0);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn only_a_taken_email_is_reported_as_already_registered() {
    let fx = fixture().await;
    let ada = fx.user("ada@example.com").await;
    let same_email = User::new("ada@example.com".to_string(), "phc-hash".to_string()).unwrap();
    let mut same_id = User::new("grace@example.com".to_string(), "phc-hash".to_string()).unwrap();
    same_id.id = ada.id;

    let mut tx = fx.transactor.begin().await.unwrap();
    let taken = fx.users.create(&mut tx, &same_email).await;
    tx.rollback().await.unwrap();
    let mut tx = fx.transactor.begin().await.unwrap();
    let other = fx.users.create(&mut tx, &same_id).await;
    tx.rollback().await.unwrap();

    assert!(
        matches!(taken, Err(UserError::EmailAlreadyExists)),
        "got {taken:?}"
    );
    assert!(
        matches!(&other, Err(UserError::Repository { sqlstate: Some(code), .. }) if code == "23505"),
        "got {other:?}"
    );
}

fn sqlstate<T: std::fmt::Debug>(result: Result<T, UserError>) -> Option<String> {
    match result {
        Err(UserError::Repository { sqlstate, .. }) => sqlstate,
        other => panic!("expected a repository error, got {other:?}"),
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn repository_errors_carry_the_database_sqlstate_and_none_without_one() {
    let fx = fixture().await;
    let orphan = RenewalAttempt::queued_now(Uuid::new_v4(), date(2031, 3, 31), Utc::now());

    let mut tx = fx.transactor.begin().await.unwrap();
    let missing_parent = fx.attempts.create(&mut tx, &orphan).await;
    tx.rollback().await.unwrap();
    let mut tx = fx.transactor.begin_read_only().await.unwrap();
    let read_only = fx
        .subscriptions
        .set_status(&mut tx, Uuid::new_v4(), SubscriptionStatus::Paused)
        .await;
    tx.rollback().await.unwrap();
    fx.db.pool.close().await;
    let no_database = fx.transactor.begin().await;

    assert_eq!(sqlstate(missing_parent).as_deref(), Some("23503"));
    assert_eq!(sqlstate(read_only).as_deref(), Some("25006"));
    assert_eq!(sqlstate(no_database), None);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_migrated_plan_catalog_is_found_by_code_and_billing_interval() {
    let fx = fixture().await;
    let mut tx = fx.transactor.begin().await.unwrap();

    let yearly = fx
        .subscriptions
        .find_plan(&mut tx, "pro", BillingInterval::Year)
        .await
        .unwrap()
        .unwrap();
    let unknown = fx
        .subscriptions
        .find_plan(&mut tx, "enterprise", BillingInterval::Month)
        .await
        .unwrap();

    assert_eq!(
        (yearly.price_minor, yearly.currency.as_str()),
        (19990, "USD")
    );
    assert_eq!(yearly.billing_interval, BillingInterval::Year);
    assert_eq!(unknown, None);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn subscriptions_round_trip_and_are_only_visible_to_their_owner() {
    let fx = fixture().await;
    let alice = fx.user("alice@example.com").await;
    let bob = fx.user("bob@example.com").await;
    let first = fx
        .subscription(alice.id, SubscriptionStatus::Active, date(2031, 3, 31))
        .await;
    let second = fx
        .subscription(alice.id, SubscriptionStatus::PastDue, date(2031, 4, 30))
        .await;

    let mut tx = fx.transactor.begin_read_only().await.unwrap();
    let loaded = fx
        .subscriptions
        .find_by_id_for_user(&mut tx, first.id, alice.id)
        .await
        .unwrap();
    assert_eq!(loaded.plan_id, "pro");
    assert_eq!(loaded.status, SubscriptionStatus::Active);
    assert_eq!(loaded.current_period_end, date(2031, 3, 31));
    assert_eq!(loaded.billing_interval, BillingInterval::Month);
    assert_eq!(
        (loaded.price_minor, loaded.currency.as_str()),
        (1999, "USD")
    );
    assert_eq!(loaded.payment_method_id, "pm_1");
    assert!(matches!(
        fx.subscriptions
            .find_by_id_for_user(&mut tx, first.id, bob.id)
            .await,
        Err(UserError::NotFound)
    ));
    assert_eq!(
        fx.subscriptions
            .find_by_id(&mut tx, first.id)
            .await
            .unwrap()
            .user_id,
        alice.id
    );

    let (page, total) = fx
        .subscriptions
        .list_for_user(&mut tx, alice.id, Pagination::new(1, 0).unwrap())
        .await
        .unwrap();
    assert_eq!((page.len(), total), (1, 2));
    assert_eq!(page[0].id, second.id);
    let (none, total) = fx
        .subscriptions
        .list_for_user(&mut tx, bob.id, Pagination::new(10, 0).unwrap())
        .await
        .unwrap();
    assert_eq!((none.len(), total), (0, 0));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn enqueueing_creates_one_attempt_per_due_active_subscription_and_never_twice() {
    let fx = fixture().await;
    let owner = fx.user("owner@example.com").await;
    let yesterday = Utc::now().date_naive() - Duration::days(1);
    let today = Utc::now().date_naive();
    let tomorrow = today + Duration::days(1);
    let overdue = fx
        .subscription(owner.id, SubscriptionStatus::Active, yesterday)
        .await;
    let due_today = fx
        .subscription(owner.id, SubscriptionStatus::Active, today)
        .await;
    let future = fx
        .subscription(owner.id, SubscriptionStatus::Active, tomorrow)
        .await;
    let past_due = fx
        .subscription(owner.id, SubscriptionStatus::PastDue, yesterday)
        .await;
    let canceled = fx
        .subscription(owner.id, SubscriptionStatus::Canceled, yesterday)
        .await;

    let mut tx = fx.transactor.begin().await.unwrap();
    let first = fx.attempts.enqueue_due(&mut tx).await.unwrap();
    let second = fx.attempts.enqueue_due(&mut tx).await.unwrap();
    tx.commit().await.unwrap();

    assert_eq!((first, second), (2, 0));
    let enqueued = fx.attempts_of(overdue.id).await;
    assert_eq!(enqueued.len(), 1);
    assert_eq!(enqueued[0].status, RenewalAttemptStatus::Pending);
    assert_eq!(enqueued[0].period_end, yesterday);
    assert_eq!(
        enqueued[0].idempotency_key,
        RenewalAttempt::idempotency_key_for(overdue.id, yesterday)
    );
    assert_eq!(fx.attempts_of(due_today.id).await.len(), 1);
    for skipped in [future.id, past_due.id, canceled.id] {
        assert!(fx.attempts_of(skipped).await.is_empty());
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn claiming_takes_the_oldest_due_claimable_row_and_concurrent_claims_never_collide() {
    let fx = fixture().await;
    let owner = fx.user("owner@example.com").await;
    let now = Utc::now();
    let mut claimable = Vec::new();
    for (offset_minutes, status) in [
        (30, RenewalAttemptStatus::FailedRetryable),
        (50, RenewalAttemptStatus::Pending),
        (10, RenewalAttemptStatus::FailedPermanent),
    ] {
        let subscription_status = if status == RenewalAttemptStatus::FailedPermanent {
            SubscriptionStatus::PastDue
        } else {
            SubscriptionStatus::Active
        };
        let subscription = fx
            .subscription(owner.id, subscription_status, date(2020, 3, 31))
            .await;
        let attempt = fx
            .attempt(
                &subscription,
                status,
                now - Duration::minutes(offset_minutes),
            )
            .await;
        claimable.push(attempt);
    }
    for (status, offset) in [
        (RenewalAttemptStatus::Succeeded, -90),
        (RenewalAttemptStatus::GivenUp, -90),
        (RenewalAttemptStatus::Charging, -90),
        (RenewalAttemptStatus::Pending, 90),
    ] {
        let subscription = fx
            .subscription(owner.id, SubscriptionStatus::Active, date(2020, 3, 31))
            .await;
        fx.attempt(&subscription, status, now + Duration::minutes(offset))
            .await;
    }
    let canceled = fx
        .subscription(owner.id, SubscriptionStatus::Canceled, date(2020, 3, 31))
        .await;
    fx.attempt(
        &canceled,
        RenewalAttemptStatus::Pending,
        now - Duration::minutes(120),
    )
    .await;

    let not_ended = fx
        .subscription(owner.id, SubscriptionStatus::PastDue, date(2999, 3, 31))
        .await;
    let moved_on = fx
        .subscription(owner.id, SubscriptionStatus::Active, date(2020, 3, 31))
        .await;
    for subscription in [&not_ended, &moved_on] {
        fx.attempt(
            subscription,
            RenewalAttemptStatus::Pending,
            now - Duration::minutes(120),
        )
        .await;
    }
    sqlx::query("UPDATE subscriptions SET current_period_end = '2020-04-30' WHERE id = $1")
        .bind(moved_on.id)
        .execute(&fx.db.pool)
        .await
        .unwrap();

    let mut first_worker = fx.transactor.begin().await.unwrap();
    let mut second_worker = fx.transactor.begin().await.unwrap();
    let mut third_worker = fx.transactor.begin().await.unwrap();
    let a = fx
        .attempts
        .claim_one_due(&mut first_worker)
        .await
        .unwrap()
        .unwrap();
    let b = fx
        .attempts
        .claim_one_due(&mut second_worker)
        .await
        .unwrap()
        .unwrap();
    let c = fx
        .attempts
        .claim_one_due(&mut third_worker)
        .await
        .unwrap()
        .unwrap();
    let mut fourth_worker = fx.transactor.begin().await.unwrap();
    let none = fx.attempts.claim_one_due(&mut fourth_worker).await.unwrap();

    assert_eq!(
        [a.id, b.id, c.id],
        [claimable[1].id, claimable[0].id, claimable[2].id]
    );
    assert!(none.is_none());
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn accounts_stored_before_addresses_were_normalised_can_still_be_found() {
    let fx = fixture().await;
    let (older, newer) = (Uuid::new_v4(), Uuid::new_v4());
    for (id, email, age) in [(older, "Ada@Example.com", 2), (newer, "ada@example.com", 1)] {
        sqlx::query(
            "INSERT INTO users (id, email, password_hash, created_at) \
             VALUES ($1, $2, 'phc-hash', now() - make_interval(days => $3))",
        )
        .bind(id)
        .bind(email)
        .bind(age)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    }

    let mut tx = fx.transactor.begin().await.unwrap();
    let mut found = Vec::new();
    for typed in ["Ada@Example.com", "ada@example.com", " ADA@EXAMPLE.COM "] {
        let user = fx.users.find_by_email(&mut tx, typed).await.unwrap();
        found.push(user.map(|u| u.id));
    }

    assert_eq!(found, [Some(older), Some(newer), Some(older)]);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_member_and_their_history_are_read_newest_first_and_only_for_that_user() {
    let fx = fixture().await;
    let memberships = PostgresMembershipRepository::new();
    let (member, other) = (Uuid::new_v4(), Uuid::new_v4());
    sqlx::query(
        "INSERT INTO memberships (user_id, balance, qualifying_stars) VALUES ($1, -10, 40)",
    )
    .bind(member)
    .execute(&fx.db.pool)
    .await
    .unwrap();
    let event = Uuid::new_v4();
    for (id, user_id, ticketed_event_id, kind, stars, minutes_ago) in [
        (1, member, Some(event), "earned", 10, 30),
        (4, member, None, "refunded", 20, 10),
        (3, member, None, "redeemed", -20, 20),
        (2, member, Some(event), "revoked", -10, 10),
        (5, other, Some(event), "earned", 10, 0),
    ] {
        sqlx::query(
            "INSERT INTO star_transactions \
             (id, user_id, booking_id, ticketed_event_id, kind, stars, created_at) \
             VALUES ($1, $2, $3, $4, $5, $6, \
             TIMESTAMPTZ '2031-03-31 12:00:00Z' - make_interval(mins => $7))",
        )
        .bind(Uuid::from_u128(id))
        .bind(user_id)
        .bind(Uuid::new_v4())
        .bind(ticketed_event_id)
        .bind(kind)
        .bind(i64::from(stars))
        .bind(minutes_ago)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    }

    let mut tx = fx.transactor.begin_read_only().await.unwrap();
    let found = memberships.find_member(&mut tx, member).await.unwrap();
    let missing = memberships.find_member(&mut tx, other).await.unwrap();
    let (first, total) = memberships
        .list_transactions(&mut tx, member, Pagination::new(3, 0).unwrap())
        .await
        .unwrap();
    let (rest, total_again) = memberships
        .list_transactions(&mut tx, member, Pagination::new(3, 3).unwrap())
        .await
        .unwrap();
    tx.commit().await.unwrap();

    assert_eq!(
        found,
        Some(Membership {
            user_id: member,
            balance: -10,
            qualifying_stars: 40,
        })
    );
    assert_eq!(missing, None);
    assert_eq!((total, total_again), (4, 4));
    let page: Vec<_> = first
        .iter()
        .chain(&rest)
        .map(|t| (t.id.as_u128(), t.kind, t.stars, t.ticketed_event_id))
        .collect();
    assert_eq!(
        page,
        [
            (2, StarTransactionKind::Revoked, -10, Some(event)),
            (4, StarTransactionKind::Refunded, 20, None),
            (3, StarTransactionKind::Redeemed, -20, None),
            (1, StarTransactionKind::Earned, 10, Some(event)),
        ]
    );
    assert_eq!(first.len(), 3);
    assert!(first.iter().chain(&rest).all(|t| t.user_id == member));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn claiming_an_event_is_once_only_and_the_member_row_is_locked_until_commit() {
    let fx = fixture().await;
    let memberships = PostgresMembershipRepository::new();
    let (event_id, user_id) = (Uuid::new_v4(), Uuid::new_v4());

    let mut tx = fx.transactor.begin().await.unwrap();
    let first = memberships.claim_event(&mut tx, event_id).await.unwrap();
    let again = memberships.claim_event(&mut tx, event_id).await.unwrap();
    tx.rollback().await.unwrap();
    let mut tx = fx.transactor.begin().await.unwrap();
    let after_rollback = memberships.claim_event(&mut tx, event_id).await.unwrap();
    tx.commit().await.unwrap();
    assert_eq!((first, again, after_rollback), (true, false, true));

    sqlx::query("INSERT INTO memberships (user_id) VALUES ($1)")
        .bind(user_id)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    let mut holder = fx.transactor.begin().await.unwrap();
    let created = memberships.lock_member(&mut holder, user_id).await.unwrap();
    assert_eq!(created, Membership::new(user_id));

    let rival_pool = fx.db.pool.clone();
    let rival = tokio::spawn(async move {
        let transactor = PgTransactor::new(rival_pool);
        let memberships = PostgresMembershipRepository::new();
        let mut tx = transactor.begin().await.unwrap();
        let member = memberships.lock_member(&mut tx, user_id).await.unwrap();
        tx.commit().await.unwrap();
        member
    });
    tokio::time::sleep(std::time::Duration::from_millis(400)).await;
    assert!(!rival.is_finished(), "the rival must wait for the lock");

    let mut member = created;
    member.earn();
    memberships.save_member(&mut holder, &member).await.unwrap();
    holder.commit().await.unwrap();
    assert_eq!(rival.await.unwrap(), member);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn concurrent_confirms_and_cancels_for_one_event_earn_and_revoke_exactly_once() {
    let fx = fixture().await;
    let transactor: Arc<dyn Transactor> = Arc::new(PgTransactor::new(fx.db.pool.clone()));
    let repository: Arc<dyn MembershipRepository> = Arc::new(PostgresMembershipRepository::new());
    let emails: Arc<dyn EmailNotificationRepository> =
        Arc::new(PostgresEmailNotificationRepository::new());
    let earn = Arc::new(EarnStarsUseCase::new(
        transactor.clone(),
        repository.clone(),
        emails.clone(),
    ));
    let revoke = Arc::new(RevokeStarsUseCase::new(transactor, repository, emails));
    let (user_id, ticketed_event_id) = (Uuid::new_v4(), Uuid::new_v4());
    sqlx::query("INSERT INTO memberships (user_id) VALUES ($1)")
        .bind(user_id)
        .execute(&fx.db.pool)
        .await
        .unwrap();
    let event = || BookingStarEvent {
        event_id: Uuid::new_v4(),
        booking_id: Uuid::new_v4(),
        user_id,
        ticketed_event_id,
    };
    let confirms: Vec<_> = (0..4).map(|_| event()).collect();
    let cancels: Vec<_> = confirms
        .iter()
        .map(|confirm| BookingStarEvent {
            event_id: Uuid::new_v4(),
            ..confirm.clone()
        })
        .collect();

    let mut earned = Vec::new();
    let handles: Vec<_> = confirms
        .iter()
        .cloned()
        .map(|event| {
            let earn = earn.clone();
            tokio::spawn(async move { earn.execute(event).await.unwrap() })
        })
        .collect();
    for handle in handles {
        earned.push(handle.await.unwrap());
    }
    let replayed = earn.execute(confirms[0].clone()).await.unwrap();

    let state = || async {
        let stars: (i64, i64) =
            sqlx::query_as("SELECT balance, qualifying_stars FROM memberships WHERE user_id = $1")
                .bind(user_id)
                .fetch_one(&fx.db.pool)
                .await
                .unwrap();
        let kinds: Vec<String> = sqlx::query_scalar(
            "SELECT kind FROM star_transactions WHERE user_id = $1 ORDER BY kind",
        )
        .bind(user_id)
        .fetch_all(&fx.db.pool)
        .await
        .unwrap();
        (stars, kinds)
    };
    let applied = |outcomes: &[StarOutcome]| {
        outcomes
            .iter()
            .filter(|outcome| **outcome == StarOutcome::Applied)
            .count()
    };
    assert_eq!(applied(&earned), 1);
    assert_eq!(replayed, StarOutcome::Duplicate);
    assert_eq!(state().await, ((10, 10), vec!["earned".to_string()]));

    let mut revoked = Vec::new();
    let handles: Vec<_> = cancels
        .iter()
        .cloned()
        .map(|event| {
            let revoke = revoke.clone();
            tokio::spawn(async move { revoke.execute(event).await.unwrap() })
        })
        .collect();
    for handle in handles {
        revoked.push(handle.await.unwrap());
    }
    let late_confirm = earn
        .execute(BookingStarEvent {
            event_id: Uuid::new_v4(),
            ..confirms[1].clone()
        })
        .await
        .unwrap();

    assert_eq!(applied(&revoked), 1);
    assert_eq!(late_confirm, StarOutcome::Unchanged);
    assert_eq!(
        state().await,
        ((0, 0), vec!["earned".to_string(), "revoked".to_string()])
    );
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn two_concurrent_redemptions_of_the_last_stars_let_exactly_one_succeed() {
    let fx = fixture().await;
    let user_id = Uuid::new_v4();
    sqlx::query("INSERT INTO memberships (user_id, balance, qualifying_stars) VALUES ($1, 20, 20)")
        .bind(user_id)
        .execute(&fx.db.pool)
        .await
        .unwrap();

    let redeem = |hold: u64| {
        let pool = fx.db.pool.clone();
        tokio::spawn(async move {
            let transactor = PgTransactor::new(pool);
            let memberships = PostgresMembershipRepository::new();
            let mut tx = transactor.begin().await.unwrap();
            let mut member = memberships
                .find_member_for_update(&mut tx, user_id)
                .await
                .unwrap()
                .unwrap();
            tokio::time::sleep(std::time::Duration::from_millis(hold)).await;
            let outcome = member.redeem(20);
            if outcome.is_ok() {
                memberships.save_member(&mut tx, &member).await.unwrap();
                memberships
                    .save_redemption(
                        &mut tx,
                        &StarRedemption {
                            request_id: Uuid::new_v4(),
                            booking_id: Uuid::new_v4(),
                            user_id,
                            stars: Some(20),
                            status: StarRedemptionStatus::Redeemed,
                        },
                    )
                    .await
                    .unwrap();
            }
            tx.commit().await.unwrap();
            outcome
        })
    };
    let first = redeem(400);
    tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    let second = redeem(0);
    let outcomes = [first.await.unwrap(), second.await.unwrap()];

    assert_eq!(
        outcomes,
        [Ok(10), Err(RedemptionRejection::InsufficientStars)]
    );
    let balance: i64 = sqlx::query_scalar("SELECT balance FROM memberships WHERE user_id = $1")
        .bind(user_id)
        .fetch_one(&fx.db.pool)
        .await
        .unwrap();
    let redeemed: i64 =
        sqlx::query_scalar("SELECT count(*) FROM star_redemptions WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(&fx.db.pool)
            .await
            .unwrap();
    assert_eq!((balance, redeemed), (0, 1));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn redemptions_are_found_by_request_and_booking_and_a_recorded_row_keeps_its_owner() {
    let fx = fixture().await;
    let memberships = PostgresMembershipRepository::new();
    let (user_id, booking_id, request_id) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
    let redeemed = StarRedemption {
        request_id,
        booking_id,
        user_id,
        stars: Some(30),
        status: StarRedemptionStatus::Redeemed,
    };

    let mut tx = fx.transactor.begin().await.unwrap();
    let unknown_member = memberships
        .find_member_for_update(&mut tx, user_id)
        .await
        .unwrap();
    let before = memberships
        .find_redemption(&mut tx, request_id)
        .await
        .unwrap();
    memberships
        .save_redemption(&mut tx, &redeemed)
        .await
        .unwrap();
    let by_request = memberships
        .find_redemption(&mut tx, request_id)
        .await
        .unwrap();
    let by_booking = memberships
        .find_redeemed_for_booking(&mut tx, booking_id)
        .await
        .unwrap();
    let hijack = memberships
        .save_redemption(
            &mut tx,
            &StarRedemption {
                user_id: Uuid::new_v4(),
                status: StarRedemptionStatus::Released,
                ..redeemed.clone()
            },
        )
        .await;
    tx.commit().await.unwrap();
    assert_eq!((unknown_member, before), (None, None));
    assert_eq!(by_request, Some(redeemed.clone()));
    assert_eq!(by_booking, Some(redeemed.clone()));
    assert!(matches!(hijack, Err(UserError::BookingMismatch)));
    let member_rows: i64 =
        sqlx::query_scalar("SELECT count(*) FROM memberships WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(&fx.db.pool)
            .await
            .unwrap();
    assert_eq!(member_rows, 0);

    let mut tx = fx.transactor.begin().await.unwrap();
    memberships
        .save_redemption(
            &mut tx,
            &StarRedemption {
                stars: None,
                status: StarRedemptionStatus::Released,
                ..redeemed.clone()
            },
        )
        .await
        .unwrap();
    let released = memberships
        .find_redemption(&mut tx, request_id)
        .await
        .unwrap();
    let no_longer_redeemed = memberships
        .find_redeemed_for_booking(&mut tx, booking_id)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(
        released,
        Some(StarRedemption {
            status: StarRedemptionStatus::Released,
            ..redeemed.clone()
        })
    );
    assert_eq!(no_longer_redeemed, None);

    let mut tx = fx.transactor.begin().await.unwrap();
    memberships
        .save_redemption(
            &mut tx,
            &StarRedemption {
                request_id: Uuid::new_v4(),
                ..redeemed.clone()
            },
        )
        .await
        .unwrap();
    let second_for_booking = memberships
        .save_redemption(
            &mut tx,
            &StarRedemption {
                request_id: Uuid::new_v4(),
                ..redeemed
            },
        )
        .await;
    assert!(matches!(
        second_for_booking,
        Err(UserError::Repository { sqlstate: Some(code), .. }) if code == "23505"
    ));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_redemption_answers_pass_through_the_outbox_on_the_membership_aggregate() {
    let fx = fixture().await;
    let memberships = PostgresMembershipRepository::new();
    let (booking_id, user_id, request_id) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());
    let redeemed = DomainEvent::StarsRedeemed(StarsRedeemed::new(
        booking_id,
        user_id,
        request_id,
        30,
        15,
        Utc::now(),
    ));
    let rejected = DomainEvent::StarRedemptionRejected(StarRedemptionRejected::new(
        booking_id,
        user_id,
        request_id,
        30,
        RejectionReason::BookingClosed,
        Utc::now(),
    ));

    let mut tx = fx.transactor.begin().await.unwrap();
    memberships.write_outbox(&mut tx, &redeemed).await.unwrap();
    memberships.write_outbox(&mut tx, &rejected).await.unwrap();
    tx.commit().await.unwrap();

    let events = published_events(&fx.db.pool).await;
    let types: Vec<_> = events.iter().map(|e| e.event_type.as_str()).collect();
    assert_eq!(types, ["StarsRedeemed", "StarRedemptionRejected"]);
    assert!(events
        .iter()
        .all(|e| e.aggregate_type == "membership" && e.aggregate_id == booking_id));
    assert_eq!(events[0].payload["discount_percent"], 15);
    assert_eq!(events[1].payload["reason"], "booking_closed");
    assert_eq!(outbox_rows(&fx.db.pool).await, 0);
}

async fn book(pool: &sqlx::PgPool, user_id: Uuid, ticketed_event_id: Uuid, status: &str) {
    sqlx::query(
        "INSERT INTO membership_bookings (booking_id, user_id, ticketed_event_id, status) \
         VALUES ($1, $2, $3, $4)",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(ticketed_event_id)
    .bind(status)
    .execute(pool)
    .await
    .unwrap();
}

fn reschedule_notice(name: &str) -> RescheduleNotice {
    RescheduleNotice {
        name: name.to_string(),
        venue: "Hall".to_string(),
        old_starts_at: Utc::now() + Duration::days(10),
        old_ends_at: Utc::now() + Duration::days(10) + Duration::hours(3),
        new_starts_at: Utc::now() + Duration::days(20),
        new_ends_at: Utc::now() + Duration::days(20) + Duration::hours(3),
    }
}

#[derive(Debug, sqlx::FromRow)]
struct StoredEmail {
    id: Uuid,
    user_id: Uuid,
    ticketed_event_id: Uuid,
    status: String,
    attempts: i32,
}

async fn stored_emails(pool: &sqlx::PgPool) -> Vec<StoredEmail> {
    sqlx::query_as::<_, StoredEmail>(
        "SELECT id, user_id, ticketed_event_id, status, attempts \
         FROM email_notifications ORDER BY created_at, user_id",
    )
    .fetch_all(pool)
    .await
    .unwrap()
}

async fn queue(
    fx: &Fixture,
    ticketed_event_id: Uuid,
    source_event_id: Uuid,
    notice: &RescheduleNotice,
) -> u64 {
    let emails = PostgresEmailNotificationRepository::new();
    let mut tx = fx.transactor.begin().await.unwrap();
    let queued = emails
        .queue_for_confirmed_holders(
            &mut tx,
            ticketed_event_id,
            source_event_id,
            notice,
            Utc::now() - Duration::minutes(1),
        )
        .await
        .unwrap();
    tx.commit().await.unwrap();
    queued
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn only_users_with_a_confirmed_booking_of_the_event_are_queued_once_each() {
    let fx = fixture().await;
    let (event, other_event) = (Uuid::new_v4(), Uuid::new_v4());
    let (ada, bob, cat, dan) = (
        Uuid::new_v4(),
        Uuid::new_v4(),
        Uuid::new_v4(),
        Uuid::new_v4(),
    );
    book(&fx.db.pool, ada, event, "confirmed").await;
    book(&fx.db.pool, ada, event, "confirmed").await;
    book(&fx.db.pool, bob, event, "confirmed").await;
    book(&fx.db.pool, bob, event, "cancelled").await;
    book(&fx.db.pool, cat, event, "cancelled").await;
    book(&fx.db.pool, dan, other_event, "confirmed").await;

    let queued = queue(&fx, event, Uuid::new_v4(), &reschedule_notice("Gala")).await;

    assert_eq!(queued, 2);
    let mut recipients: Vec<_> = stored_emails(&fx.db.pool)
        .await
        .iter()
        .map(|e| e.user_id)
        .collect();
    recipients.sort();
    let mut expected = vec![ada, bob];
    expected.sort();
    assert_eq!(recipients, expected);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn queuing_again_for_the_same_source_event_adds_nothing() {
    let fx = fixture().await;
    let event = Uuid::new_v4();
    book(&fx.db.pool, Uuid::new_v4(), event, "confirmed").await;
    let (source, notice) = (Uuid::new_v4(), reschedule_notice("Gala"));

    let first = queue(&fx, event, source, &notice).await;
    let again = queue(&fx, event, source, &notice).await;

    assert_eq!((first, again), (1, 0));
    assert_eq!(stored_emails(&fx.db.pool).await.len(), 1);
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn an_event_with_no_confirmed_holder_queues_nothing() {
    let fx = fixture().await;
    let event = Uuid::new_v4();
    book(&fx.db.pool, Uuid::new_v4(), event, "cancelled").await;

    let queued = queue(&fx, event, Uuid::new_v4(), &reschedule_notice("Gala")).await;

    assert_eq!(queued, 0);
    assert!(stored_emails(&fx.db.pool).await.is_empty());
}

struct Withdrawal {
    fx: Fixture,
    event: Uuid,
    other_event: Uuid,
    sent: Uuid,
    in_flight: Uuid,
}

async fn event_with_a_sent_an_in_flight_and_an_unclaimed_notice() -> Withdrawal {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let (event, other_event) = (Uuid::new_v4(), Uuid::new_v4());
    let (ada, bob, cat) = (
        fx.user("ada@example.com").await,
        fx.user("bob@example.com").await,
        fx.user("cat@example.com").await,
    );
    for user in [&ada, &bob, &cat] {
        book(&fx.db.pool, user.id, event, "confirmed").await;
    }
    queue(&fx, event, Uuid::new_v4(), &reschedule_notice("Gala")).await;

    let mut tx = fx.transactor.begin().await.unwrap();
    let claimed = emails
        .claim_due(&mut tx, MAX_EMAIL_ATTEMPTS, 2, Duration::seconds(600))
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(claimed.len(), 2);
    let (sent, in_flight) = (claimed[0].id, claimed[1].id);
    let mut tx = fx.transactor.begin().await.unwrap();
    assert!(emails.mark_sent(&mut tx, sent, 1).await.unwrap());
    tx.commit().await.unwrap();

    book(&fx.db.pool, ada.id, other_event, "confirmed").await;
    queue(&fx, other_event, Uuid::new_v4(), &reschedule_notice("Expo")).await;

    let mut tx = fx.transactor.begin().await.unwrap();
    emails
        .withdraw_pending_for_event(&mut tx, event)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    Withdrawal {
        fx,
        event,
        other_event,
        sent,
        in_flight,
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn withdrawing_marks_only_the_events_pending_notices_and_keeps_their_attempts() {
    let w = event_with_a_sent_an_in_flight_and_an_unclaimed_notice().await;

    let stored = stored_emails(&w.fx.db.pool).await;

    let state_of = |id: Uuid| {
        let email = stored.iter().find(|e| e.id == id).unwrap();
        (email.status.as_str(), email.attempts)
    };
    assert_eq!(state_of(w.sent), ("sent", 1));
    assert_eq!(state_of(w.in_flight), ("withdrawn", 1));
    let unclaimed = stored
        .iter()
        .find(|e| e.ticketed_event_id == w.event && e.id != w.sent && e.id != w.in_flight)
        .unwrap();
    assert_eq!(
        (unclaimed.status.as_str(), unclaimed.attempts),
        ("withdrawn", 0)
    );
    let other = stored
        .iter()
        .find(|e| e.ticketed_event_id == w.other_event)
        .unwrap();
    assert_eq!((other.status.as_str(), other.attempts), ("pending", 0));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_withdrawn_notice_is_not_claimed_again_and_its_late_result_write_changes_nothing() {
    let w = event_with_a_sent_an_in_flight_and_an_unclaimed_notice().await;
    let emails = PostgresEmailNotificationRepository::new();

    let mut tx = w.fx.transactor.begin().await.unwrap();
    let late_result = emails.mark_sent(&mut tx, w.in_flight, 1).await.unwrap();
    let claimed_after = emails
        .claim_due(&mut tx, MAX_EMAIL_ATTEMPTS, 10, Duration::seconds(600))
        .await
        .unwrap();
    tx.commit().await.unwrap();

    assert!(!late_result);
    let stored = stored_emails(&w.fx.db.pool).await;
    let in_flight = stored.iter().find(|e| e.id == w.in_flight).unwrap();
    assert_eq!(in_flight.status, "withdrawn");
    let other = stored
        .iter()
        .find(|e| e.ticketed_event_id == w.other_event)
        .unwrap();
    assert_eq!(
        claimed_after.iter().map(|c| c.id).collect::<Vec<_>>(),
        [other.id]
    );
}

async fn waiting_on_a_lock(pool: &sqlx::PgPool) -> bool {
    sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS (SELECT 1 FROM pg_stat_activity \
         WHERE datname = current_database() AND wait_event_type = 'Lock')",
    )
    .fetch_one(pool)
    .await
    .unwrap()
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn the_event_lock_makes_a_rival_on_the_same_event_wait_but_not_one_on_another_event() {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let (event, other_event) = (Uuid::new_v4(), Uuid::new_v4());

    let mut holder = fx.transactor.begin().await.unwrap();
    emails.lock_event(&mut holder, event).await.unwrap();

    let pool = fx.db.pool.clone();
    let rival = tokio::spawn(async move {
        let transactor = PgTransactor::new(pool);
        let mut tx = transactor.begin().await.unwrap();
        PostgresEmailNotificationRepository::new()
            .lock_event(&mut tx, event)
            .await
            .unwrap();
        tx.commit().await.unwrap();
    });
    let mut waited = false;
    for _ in 0..200 {
        if waiting_on_a_lock(&fx.db.pool).await {
            waited = true;
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    }
    assert!(waited, "the rival never waited on the lock");
    assert!(!rival.is_finished());

    let mut elsewhere = fx.transactor.begin().await.unwrap();
    emails
        .lock_event(&mut elsewhere, other_event)
        .await
        .unwrap();
    elsewhere.commit().await.unwrap();

    holder.commit().await.unwrap();
    tokio::time::timeout(std::time::Duration::from_secs(10), rival)
        .await
        .expect("the rival must finish once the holder commits")
        .unwrap();
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_stalled_event_lock_holder_makes_a_rival_fail_with_a_retryable_lock_timeout() {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let event = Uuid::new_v4();
    let mut holder = fx.transactor.begin().await.unwrap();
    emails.lock_event(&mut holder, event).await.unwrap();

    let mut rival = fx.transactor.begin().await.unwrap();
    let refused = emails.lock_event(&mut rival, event).await;

    assert_eq!(sqlstate(refused), Some("55P03".to_string()));
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_late_holder_is_queued_only_the_latest_recorded_notice_once_and_nothing_after_a_cancel() {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let (event, unrecorded_event) = (Uuid::new_v4(), Uuid::new_v4());
    let (first, latest, late) = (Uuid::new_v4(), Uuid::new_v4(), Uuid::new_v4());

    let mut tx = fx.transactor.begin().await.unwrap();
    emails
        .record_reschedule(&mut tx, event, first, &reschedule_notice("Gala"))
        .await
        .unwrap();
    emails
        .record_reschedule(&mut tx, event, latest, &reschedule_notice("Gala moved"))
        .await
        .unwrap();
    let queued = emails
        .queue_latest_reschedule_for_holder(&mut tx, event, late, Utc::now() - Duration::minutes(1))
        .await
        .unwrap();
    let again = emails
        .queue_latest_reschedule_for_holder(&mut tx, event, late, Utc::now() - Duration::minutes(1))
        .await
        .unwrap();
    let unrecorded = emails
        .queue_latest_reschedule_for_holder(
            &mut tx,
            unrecorded_event,
            late,
            Utc::now() - Duration::minutes(1),
        )
        .await
        .unwrap();
    emails.clear_reschedule(&mut tx, event).await.unwrap();
    let after_cancel = emails
        .queue_latest_reschedule_for_holder(
            &mut tx,
            event,
            Uuid::new_v4(),
            Utc::now() - Duration::minutes(1),
        )
        .await
        .unwrap();
    tx.commit().await.unwrap();

    assert_eq!((queued, again, unrecorded, after_cancel), (1, 0, 0, 0));
    let stored = sqlx::query_as::<_, (Uuid, Uuid, String, String)>(
        "SELECT user_id, source_event_id, payload->>'name', status FROM email_notifications",
    )
    .fetch_all(&fx.db.pool)
    .await
    .unwrap();
    assert_eq!(
        stored,
        [(
            late,
            latest,
            "Gala moved".to_string(),
            "pending".to_string()
        )]
    );
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn withdrawing_for_one_user_leaves_other_holders_and_other_events_and_their_attempts_alone() {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let (event, other_event) = (Uuid::new_v4(), Uuid::new_v4());
    let (ada, bob) = (Uuid::new_v4(), Uuid::new_v4());
    for user in [ada, bob] {
        book(&fx.db.pool, user, event, "confirmed").await;
    }
    book(&fx.db.pool, ada, other_event, "confirmed").await;
    queue(&fx, event, Uuid::new_v4(), &reschedule_notice("Gala")).await;
    queue(&fx, other_event, Uuid::new_v4(), &reschedule_notice("Expo")).await;
    sqlx::query("UPDATE email_notifications SET attempts = 3")
        .execute(&fx.db.pool)
        .await
        .unwrap();

    let mut tx = fx.transactor.begin().await.unwrap();
    let withdrawn = emails
        .withdraw_pending_for_user_event(&mut tx, event, ada)
        .await
        .unwrap();
    tx.commit().await.unwrap();

    assert_eq!(withdrawn, 1);
    let state: Vec<_> = stored_emails(&fx.db.pool)
        .await
        .into_iter()
        .map(|e| (e.user_id, e.ticketed_event_id, e.status, e.attempts))
        .collect();
    for expected in [
        (ada, event, "withdrawn", 3),
        (bob, event, "pending", 3),
        (ada, other_event, "pending", 3),
    ] {
        assert!(
            state.contains(&(expected.0, expected.1, expected.2.to_string(), expected.3)),
            "missing {expected:?} in {state:?}"
        );
    }
}

#[tokio::test]
#[ignore = "requires Docker (or TEST_DATABASE_URL)"]
async fn a_holder_who_revoked_and_rebooked_gets_the_withdrawn_notice_re_armed_unless_it_was_already_claimed(
) {
    let fx = fixture().await;
    let emails = PostgresEmailNotificationRepository::new();
    let (event, source) = (Uuid::new_v4(), Uuid::new_v4());
    let (ada, bob) = (
        fx.user("ada@example.com").await,
        fx.user("bob@example.com").await,
    );
    for user in [&ada, &bob] {
        book(&fx.db.pool, user.id, event, "confirmed").await;
    }
    let mut tx = fx.transactor.begin().await.unwrap();
    emails
        .record_reschedule(&mut tx, event, source, &reschedule_notice("Gala moved"))
        .await
        .unwrap();
    tx.commit().await.unwrap();
    queue(&fx, event, source, &reschedule_notice("Gala moved")).await;
    sqlx::query("UPDATE email_notifications SET attempts = 2 WHERE user_id = $1")
        .bind(bob.id)
        .execute(&fx.db.pool)
        .await
        .unwrap();

    let mut tx = fx.transactor.begin().await.unwrap();
    for user in [ada.id, bob.id] {
        emails
            .withdraw_pending_for_user_event(&mut tx, event, user)
            .await
            .unwrap();
    }
    let rearmed = [ada.id, bob.id];
    let mut counts = Vec::new();
    for user in rearmed {
        counts.push(
            emails
                .queue_latest_reschedule_for_holder(
                    &mut tx,
                    event,
                    user,
                    Utc::now() - Duration::minutes(1),
                )
                .await
                .unwrap(),
        );
    }
    tx.commit().await.unwrap();

    assert_eq!(counts, [1, 0]);
    let rows = sqlx::query_as::<_, (Uuid, String, i32)>(
        "SELECT user_id, status, attempts FROM email_notifications",
    )
    .fetch_all(&fx.db.pool)
    .await
    .unwrap();
    assert_eq!(rows.len(), 2);
    assert!(rows.contains(&(ada.id, "pending".to_string(), 0)));
    assert!(rows.contains(&(bob.id, "withdrawn".to_string(), 2)));
}
