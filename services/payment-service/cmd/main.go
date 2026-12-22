package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	httpadapter "github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/adapter/http"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/db"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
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

	router := httpadapter.NewRouter(
		httpadapter.NewHealthHandler(pool),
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
	return srv.Shutdown(shutdownCtx)
}
