package job

import (
	"context"
	"time"

	"github.com/prometheus/client_golang/prometheus"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/usecase"
)

type ReconcileRunner interface {
	Execute(ctx context.Context) (usecase.ReconcileTally, error)
}

type ReconcileJob struct {
	runner   ReconcileRunner
	interval time.Duration
	log      logger.Logger
}

func NewReconcileJob(runner ReconcileRunner, interval time.Duration, log logger.Logger) *ReconcileJob {
	return &ReconcileJob{runner: runner, interval: interval, log: log}
}

func (j *ReconcileJob) Run(ctx context.Context) {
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

func (j *ReconcileJob) tick(ctx context.Context) {
	tally, err := j.runner.Execute(ctx)
	if err != nil {
		j.log.Error("reconcile job tick failed", "err", err.Error())
	}
	if tally.Claimed > 0 {
		j.log.Info("reconcile job tick", "claimed", tally.Claimed, "settled", tally.Settled, "expired", tally.Expired, "closed", tally.Closed,
			"retrying", tally.Retrying, "given_up", tally.GivenUp, "abandoned", tally.Abandoned)
	}
}

type OverduePaymentsCounter interface {
	Execute(ctx context.Context) (domain.OverduePayments, error)
}

type overduePaymentsCollector struct {
	counter OverduePaymentsCounter
	log     logger.Logger
	count   *prometheus.Desc
	age     *prometheus.Desc
}

func RegisterOverduePaymentsGauges(counter OverduePaymentsCounter, log logger.Logger) {
	prometheus.MustRegister(&overduePaymentsCollector{
		counter: counter,
		log:     log,
		count:   prometheus.NewDesc("payment_pending_overdue", "Pending payments past their session expiry.", nil, nil),
		age:     prometheus.NewDesc("payment_pending_overdue_oldest_age_seconds", "Age of the oldest pending payment past its session expiry, 0 when there is none.", nil, nil),
	})
}

func (c *overduePaymentsCollector) Describe(ch chan<- *prometheus.Desc) {
	ch <- c.count
	ch <- c.age
}

func (c *overduePaymentsCollector) Collect(ch chan<- prometheus.Metric) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	overdue, err := c.counter.Execute(ctx)
	if err != nil {
		c.log.Error("overdue payments gauges unavailable", "err", err.Error())
		return
	}
	var age float64
	if overdue.OldestCreatedAt != nil {
		age = time.Since(*overdue.OldestCreatedAt).Seconds()
	}
	ch <- prometheus.MustNewConstMetric(c.count, prometheus.GaugeValue, float64(overdue.Count))
	ch <- prometheus.MustNewConstMetric(c.age, prometheus.GaugeValue, age)
}
