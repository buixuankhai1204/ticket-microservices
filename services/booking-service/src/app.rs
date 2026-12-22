use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;

use chrono::TimeDelta;
use jsonwebtoken::DecodingKey;
use rdkafka::error::KafkaError;
use sqlx::migrate::{MigrateError, Migrator};
use sqlx::{Connection, PgConnection};
use uuid::Uuid;

use crate::adapter::http::AppState;
use crate::adapter::messaging::kafka::{
    ApplyDiscountHandler, CancelBookingHandler, EventCancelledHandler, HoldBookingHandler,
    PaymentSucceededHandler, RejectDiscountHandler, SagaConsumer,
};
use crate::adapter::repository::postgres::PostgresBookingRepository;
use crate::platform::db::DbPool;
use crate::platform::port::{BookingRepository, PgTransactor, Transactor};
use crate::usecase::reap_pending_bookings::CLOSED_EVENT_SLOTS_PER_TICK;
use crate::usecase::{
    AdminGetBookingUseCase, AdminListBookingsUseCase, ApplyDiscountUseCase,
    CancelBookingByAdminUseCase, CancelBookingUseCase, CancelOwnBookingUseCase,
    CheckInBookingUseCase, CheckoutBookingUseCase, ConfirmBookingUseCase,
    ConfirmFromPaymentUseCase, CreateBookingUseCase, GetBookingUseCase, HoldBookingUseCase,
    ListBookingsUseCase, ReapPendingBookingsUseCase, RecordEventClosureUseCase,
    RejectDiscountUseCase, ReportBookingHealthUseCase, RequestDiscountUseCase,
    SummarizeEventBookingsUseCase, WithdrawDiscountUseCase,
};

pub struct AppConfig {
    pub jwt_public_key: DecodingKey,
    pub jwt_issuer: String,
    pub kafka_brokers: String,
    pub seat_reservation_topic: String,
    pub membership_events_topic: String,
    pub event_events_topic: String,
    pub payment_events_topic: String,
    pub consumer_group_suffix: String,
    pub consumer_max_attempts: u32,
    pub pending_timeout_secs: i64,
    pub reaper_interval_secs: u64,
    pub hold_timeout_secs: u32,
    pub admin_user_ids: HashSet<Uuid>,
    pub payments_enabled: bool,
    pub payment_currency: String,
}

pub struct App {
    pub state: Arc<AppState>,
    pub reaper: ReapPendingBookingsUseCase,
    pub health_reporter: ReportBookingHealthUseCase,
    hold_booking: Arc<HoldBookingUseCase>,
    cancel_booking: Arc<CancelBookingUseCase>,
    apply_discount: Arc<ApplyDiscountUseCase>,
    reject_discount: Arc<RejectDiscountUseCase>,
    record_event_closure: Arc<RecordEventClosureUseCase>,
    confirm_from_payment: Arc<ConfirmFromPaymentUseCase>,
    config: AppConfig,
}

const MIGRATION_LOCK_KEY: i64 = 0x0062_6f6f_6b69_6e67;
const MIGRATION_LOCK_POLL: Duration = Duration::from_millis(200);

pub async fn migrate(pool: &DbPool) -> Result<(), MigrateError> {
    let mut conn = pool.acquire().await?.detach();
    let outcome = migrate_holding_lock(&mut conn).await;
    let _ = conn.close().await;
    outcome
}

async fn migrate_holding_lock(conn: &mut PgConnection) -> Result<(), MigrateError> {
    while !sqlx::query_scalar::<_, bool>("SELECT pg_try_advisory_lock($1)")
        .bind(MIGRATION_LOCK_KEY)
        .fetch_one(&mut *conn)
        .await?
    {
        tokio::time::sleep(MIGRATION_LOCK_POLL).await;
    }
    let mut migrator = sqlx::migrate!("./migrations");
    migrator.set_locking(false);
    drop_invalid_concurrent_indexes(conn, &migrator).await?;
    migrator.run(&mut *conn).await
}

async fn drop_invalid_concurrent_indexes(
    conn: &mut PgConnection,
    migrator: &Migrator,
) -> Result<(), MigrateError> {
    let built_concurrently: Vec<String> = migrator
        .iter()
        .filter(|migration| migration.no_tx)
        .filter_map(|migration| concurrent_index_name(&migration.sql))
        .collect();
    let invalid: Vec<String> = sqlx::query_scalar(
        "SELECT quote_ident(c.relname) FROM pg_index i \
         JOIN pg_class c ON c.oid = i.indexrelid \
         WHERE NOT i.indisvalid AND c.relname = ANY($1) \
         AND c.relnamespace = current_schema()::regnamespace",
    )
    .bind(&built_concurrently)
    .fetch_all(&mut *conn)
    .await?;
    for index in invalid {
        tracing::warn!(index = %index, "dropping an index a failed concurrent build left invalid");
        sqlx::raw_sql(&format!("DROP INDEX CONCURRENTLY IF EXISTS {index}"))
            .execute(&mut *conn)
            .await?;
    }
    Ok(())
}

fn concurrent_index_name(sql: &str) -> Option<String> {
    const PREFIX: [&str; 6] = ["CREATE", "INDEX", "CONCURRENTLY", "IF", "NOT", "EXISTS"];
    let words: Vec<&str> = sql
        .lines()
        .filter(|line| !line.trim_start().starts_with("--"))
        .flat_map(str::split_whitespace)
        .collect();
    words
        .windows(PREFIX.len() + 1)
        .find(|window| {
            window
                .iter()
                .zip(PREFIX)
                .all(|(word, expected)| word.eq_ignore_ascii_case(expected))
        })
        .map(|window| window[PREFIX.len()].to_string())
}

impl App {
    pub fn new(pool: DbPool, config: AppConfig) -> Self {
        let booking_repository: Arc<dyn BookingRepository> =
            Arc::new(PostgresBookingRepository::new());
        let transactor: Arc<dyn Transactor> = Arc::new(PgTransactor::new(pool.clone()));

        let hold_booking = Arc::new(HoldBookingUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
            TimeDelta::seconds(config.hold_timeout_secs.into()),
        ));
        let cancel_booking = Arc::new(CancelBookingUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
        ));
        let apply_discount = Arc::new(ApplyDiscountUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
        ));
        let reject_discount = Arc::new(RejectDiscountUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
        ));
        let record_event_closure = Arc::new(RecordEventClosureUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
        ));
        let confirm_from_payment = Arc::new(ConfirmFromPaymentUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
        ));
        let reaper = ReapPendingBookingsUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
            config.pending_timeout_secs,
            100,
            CLOSED_EVENT_SLOTS_PER_TICK,
        );
        let health_reporter = ReportBookingHealthUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
            config.pending_timeout_secs + 2 * config.reaper_interval_secs as i64,
            2 * config.reaper_interval_secs as i64,
        );

        let state = Arc::new(AppState {
            confirm_booking: ConfirmBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
                config.payments_enabled,
            ),
            checkout_booking: CheckoutBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
                config.payment_currency.clone(),
            ),
            payments_enabled: config.payments_enabled,
            cancel_own_booking: CancelOwnBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            get_booking: GetBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            list_bookings: ListBookingsUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            create_booking: CreateBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            request_discount: RequestDiscountUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            withdraw_discount: WithdrawDiscountUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            admin_list_bookings: AdminListBookingsUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            admin_get_booking: AdminGetBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            summarize_event_bookings: SummarizeEventBookingsUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            cancel_booking_by_admin: CancelBookingByAdminUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            check_in_booking: CheckInBookingUseCase::new(
                Arc::clone(&transactor),
                Arc::clone(&booking_repository),
            ),
            db_pool: pool,
            jwt_decoding_key: config.jwt_public_key.clone(),
            jwt_issuer: config.jwt_issuer.clone(),
            admin_user_ids: config.admin_user_ids.clone(),
        });

        Self {
            state,
            reaper,
            health_reporter,
            hold_booking,
            cancel_booking,
            apply_discount,
            reject_discount,
            record_event_closure,
            confirm_from_payment,
            config,
        }
    }

    pub fn hold_consumer(&self) -> Result<SagaConsumer<HoldBookingHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.seat_reservation_topic,
            self.config.consumer_max_attempts,
            HoldBookingHandler::new(
                Arc::clone(&self.hold_booking),
                &self.config.consumer_group_suffix,
            ),
        )
    }

    pub fn cancel_consumer(&self) -> Result<SagaConsumer<CancelBookingHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.seat_reservation_topic,
            self.config.consumer_max_attempts,
            CancelBookingHandler::new(
                Arc::clone(&self.cancel_booking),
                &self.config.consumer_group_suffix,
            ),
        )
    }

    pub fn apply_discount_consumer(
        &self,
    ) -> Result<SagaConsumer<ApplyDiscountHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.membership_events_topic,
            self.config.consumer_max_attempts,
            ApplyDiscountHandler::new(
                Arc::clone(&self.apply_discount),
                &self.config.consumer_group_suffix,
            ),
        )
    }

    pub fn reject_discount_consumer(
        &self,
    ) -> Result<SagaConsumer<RejectDiscountHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.membership_events_topic,
            self.config.consumer_max_attempts,
            RejectDiscountHandler::new(
                Arc::clone(&self.reject_discount),
                &self.config.consumer_group_suffix,
            ),
        )
    }

    pub fn event_cancelled_consumer(
        &self,
    ) -> Result<SagaConsumer<EventCancelledHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.event_events_topic,
            self.config.consumer_max_attempts,
            EventCancelledHandler::new(
                Arc::clone(&self.record_event_closure),
                &self.config.consumer_group_suffix,
            ),
        )
    }

    pub fn payment_succeeded_consumer(
        &self,
    ) -> Result<SagaConsumer<PaymentSucceededHandler>, KafkaError> {
        SagaConsumer::new(
            &self.config.kafka_brokers,
            &self.config.payment_events_topic,
            self.config.consumer_max_attempts,
            PaymentSucceededHandler::new(
                Arc::clone(&self.confirm_from_payment),
                &self.config.consumer_group_suffix,
            ),
        )
    }
}
