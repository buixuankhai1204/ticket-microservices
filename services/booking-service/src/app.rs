use std::sync::Arc;

use chrono::TimeDelta;
use jsonwebtoken::DecodingKey;
use rdkafka::error::KafkaError;

use crate::adapter::http::AppState;
use crate::adapter::messaging::kafka::{CancelBookingHandler, HoldBookingHandler, SagaConsumer};
use crate::adapter::repository::postgres::PostgresBookingRepository;
use crate::platform::db::DbPool;
use crate::platform::port::{BookingRepository, PgTransactor, Transactor};
use crate::usecase::{
    CancelBookingUseCase, CancelOwnBookingUseCase, ConfirmBookingUseCase, CreateBookingUseCase,
    GetBookingUseCase, HoldBookingUseCase, ListBookingsUseCase, ReapPendingBookingsUseCase,
    ReportBookingHealthUseCase, RequestDiscountUseCase, WithdrawDiscountUseCase,
};

pub struct AppConfig {
    pub jwt_public_key: DecodingKey,
    pub jwt_issuer: String,
    pub kafka_brokers: String,
    pub seat_reservation_topic: String,
    pub consumer_group_suffix: String,
    pub consumer_max_attempts: u32,
    pub pending_timeout_secs: i64,
    pub reaper_interval_secs: u64,
    pub hold_timeout_secs: u32,
}

pub struct App {
    pub state: Arc<AppState>,
    pub reaper: ReapPendingBookingsUseCase,
    pub health_reporter: ReportBookingHealthUseCase,
    hold_booking: Arc<HoldBookingUseCase>,
    cancel_booking: Arc<CancelBookingUseCase>,
    config: AppConfig,
}

pub async fn migrate(pool: &DbPool) -> Result<(), sqlx::migrate::MigrateError> {
    sqlx::migrate!("./migrations").run(pool).await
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
        let reaper = ReapPendingBookingsUseCase::new(
            Arc::clone(&transactor),
            Arc::clone(&booking_repository),
            config.pending_timeout_secs,
            100,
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
            ),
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
            db_pool: pool,
            jwt_decoding_key: config.jwt_public_key.clone(),
            jwt_issuer: config.jwt_issuer.clone(),
        });

        Self {
            state,
            reaper,
            health_reporter,
            hold_booking,
            cancel_booking,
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
}
