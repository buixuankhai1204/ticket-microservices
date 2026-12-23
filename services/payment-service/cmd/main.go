package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"

	httpadapter "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/http"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/job"
	kafkaconsumer "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/messaging/kafka"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/provider"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/repository/postgres"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/db"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

func main() {
	log := logger.New()
	if err := run(log); err != nil {
		log.Error("fatal", "err", err.Error())
		os.Exit(1)
	}
}

func run(log logger.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}

	pool, err := db.NewPool(ctx, cfg.DatabaseURL, cfg.DBMaxConns)
	if err != nil {
		return err
	}
	defer pool.Close()
	db.RegisterPoolMetrics(pool)

	if err := db.Migrate(ctx, pool); err != nil {
		return err
	}

	repo := postgres.New()
	recordPayable := usecase.NewRecordPayableUseCase(pool, repo)
	cancelForBooking := usecase.NewCancelForBookingUseCase(pool, repo, cfg.Currency)

	bookingKafkaCfg := kafkaconsumer.Config{
		Brokers:     cfg.KafkaBrokers,
		Topic:       cfg.KafkaBookingEventsTopic,
		MaxAttempts: cfg.KafkaConsumerMaxAttempts,
	}
	consumers := []consumerRunner{
		kafkaconsumer.NewConsumer(bookingKafkaCfg, kafkaconsumer.WithGroupSuffix(kafkaconsumer.BookingPaymentRequestedSpec(recordPayable), cfg.KafkaGroupSuffix), log),
		kafkaconsumer.NewConsumer(bookingKafkaCfg, kafkaconsumer.WithGroupSuffix(kafkaconsumer.BookingCancelledSpec(cancelForBooking), cfg.KafkaGroupSuffix), log),
	}
	for _, c := range consumers {
		defer func(c consumerRunner) { _ = c.Close() }(c)
	}

	var consumersWG sync.WaitGroup
	for _, c := range consumers {
		consumersWG.Add(1)
		go func(c consumerRunner) {
			defer consumersWG.Done()
			if err := c.Run(ctx); err != nil {
				log.Error("kafka consumer exited with error", "err", err.Error())
			}
		}(c)
	}

	providers := provider.NewFactory(cfg)
	var stubPage *httpadapter.StubPageHandler
	if stubProvider := providers.Stub(); stubProvider != nil {
		stubPage = httpadapter.NewStubPageHandler(stubProvider)
	}
	payments := httpadapter.NewPaymentHandler(
		usecase.NewCreatePaymentUseCase(pool, repo, providers, cfg.ReturnURL),
		usecase.NewGetPaymentUseCase(pool, repo),
		usecase.NewListPaymentsUseCase(pool, repo),
		log,
		cfg.TrustProxyHeaders,
	)
	var stubProvider domain.PaymentProvider
	if p := providers.Stub(); p != nil {
		stubProvider = p
	}
	handleProviderEvent := usecase.NewHandleProviderEventUseCase(pool, repo)
	webhooks := httpadapter.NewWebhookHandler(
		handleProviderEvent,
		providers,
		stubProvider,
		cfg.ReturnURL,
		log,
	)
	refundJob := job.NewRefundJob(
		usecase.NewRunRefundsUseCase(pool, repo, postgres.NewAdvisoryLocker(pool), providers, usecase.RefundSettings{
			BatchSize:   cfg.RefundBatchSize,
			MaxAttempts: cfg.RefundMaxAttempts,
			StaleAfter:  cfg.RefundStaleAfter,
		}, log),
		cfg.RefundInterval,
		log,
	)
	job.RegisterFailedRefundsGauge(usecase.NewCountFailedRefundsUseCase(pool, repo), log)
	reconcileJob := job.NewReconcileJob(
		usecase.NewReconcilePendingUseCase(pool, repo, postgres.NewAdvisoryLocker(pool), providers, handleProviderEvent, usecase.ReconcileSettings{
			BatchSize: cfg.ReconcileBatchSize,
			Lease:     5 * time.Minute,
		}, log),
		cfg.ReconcileInterval,
		log,
	)
	job.RegisterOverduePaymentsGauges(usecase.NewCountOverduePaymentsUseCase(pool, repo), log)
	var jobsWG sync.WaitGroup
	jobsWG.Add(1)
	go func() {
		defer jobsWG.Done()
		reconcileJob.Run(ctx)
	}()
	jobsWG.Add(1)
	go func() {
		defer jobsWG.Done()
		refundJob.Run(ctx)
	}()

	router := httpadapter.NewRouterWithRoutes(
		httpadapter.Routes{
			Health:   httpadapter.NewHealthHandler(pool),
			StubPage: stubPage,
			Payments: payments,
			Webhooks: webhooks,
			Auth:     httpadapter.NewAuth(cfg.JWTPublicKey, cfg.JWTIssuer),
		},
		httpadapter.RequestID(),
		httpadapter.AccessLog(log),
		httpadapter.Metrics(),
	)

	srv := &http.Server{
		Addr:              ":" + strconv.Itoa(cfg.Port),
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
	}

	serverErr := make(chan error, 1)
	go func() {
		log.Info("payment-service listening", "port", cfg.Port, "provider_mode", cfg.ProviderMode, "env", cfg.Env)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serverErr <- err
		}
	}()

	select {
	case err := <-serverErr:
		return err
	case <-ctx.Done():
		log.Info("shutdown signal received, draining in-flight requests")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), cfg.ShutdownGrace)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return err
	}

	consumersWG.Wait()
	jobsWG.Wait()
	return nil
}

type consumerRunner interface {
	Run(context.Context) error
	Close() error
}
