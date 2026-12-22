package job

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/prometheus/client_golang/prometheus"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/port"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type RefundRunner interface {
	Execute(ctx context.Context) (usecase.RefundTally, error)
}

type RefundJob struct {
	runner   RefundRunner
	interval time.Duration
	log      logger.Logger
}

func NewRefundJob(runner RefundRunner, interval time.Duration, log logger.Logger) *RefundJob {
	return &RefundJob{runner: runner, interval: interval, log: log}
}

func (j *RefundJob) Run(ctx context.Context) {
	ticker := time.NewTicker(j.interval)
	defer ticker.Stop()
	for {
		j.tick(ctx)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (j *RefundJob) tick(ctx context.Context) {
	tally, err := j.runner.Execute(ctx)
	if err != nil {
		j.log.Error("refund job tick failed", "err", err.Error())
	}
	if tally.Claimed > 0 || tally.Requeued > 0 {
		j.log.Info("refund job tick", "requeued", tally.Requeued, "claimed", tally.Claimed, "refunded", tally.Refunded,
			"retrying", tally.Retrying, "failed", tally.Failed, "abandoned", tally.Abandoned)
	}
}

type FailedRefundCounter interface {
	CountFailedRefunds(ctx context.Context, tx pgx.Tx) (int, error)
}

type failedRefundsCollector struct {
	db   port.Transactor
	repo FailedRefundCounter
	desc *prometheus.Desc
}

func RegisterFailedRefundsGauge(db port.Transactor, repo FailedRefundCounter) {
	prometheus.MustRegister(&failedRefundsCollector{
		db:   db,
		repo: repo,
		desc: prometheus.NewDesc("payment_refunds_failed", "Payments whose refund failed and needs an operator.", nil, nil),
	})
}

func (c *failedRefundsCollector) Describe(ch chan<- *prometheus.Desc) { ch <- c.desc }

func (c *failedRefundsCollector) Collect(ch chan<- prometheus.Metric) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	tx, err := c.db.BeginTx(ctx, pgx.TxOptions{AccessMode: pgx.ReadOnly})
	if err != nil {
		return
	}
	defer tx.Rollback(ctx)
	n, err := c.repo.CountFailedRefunds(ctx, tx)
	if err != nil {
		return
	}
	ch <- prometheus.MustNewConstMetric(c.desc, prometheus.GaugeValue, float64(n))
}
