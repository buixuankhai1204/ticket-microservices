package provider

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus/testutil"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/config"
)

func count(method, operation, outcome string) float64 {
	return testutil.ToFloat64(requestsTotal.WithLabelValues(method, operation, outcome))
}

func TestProviderCallsAreCountedByTheirOutcome(t *testing.T) {
	ctx := context.Background()
	healthy := NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: "key", StubQueryMode: "paid"})
	down := NewFactory(config.Config{ProviderMode: config.ProviderModeStub, StubSecret: "key", StubFailCreate: true, StubQueryMode: "unreachable"})
	unconfigured := NewFactory(config.Config{ProviderMode: config.ProviderModeLive})

	of := func(f *Factory, method domain.Method) domain.PaymentProvider {
		p, err := f.For(method)
		if err != nil {
			t.Fatal(err)
		}
		return p
	}
	webhook := func(p domain.PaymentProvider) {
		_, _ = p.ParseWebhook(domain.WebhookRequest{Body: []byte("payment_id=" + uuid.NewString())}, func(uuid.UUID) (int64, bool) { return 0, false })
	}

	cases := []struct {
		method, operation, outcome string
		call                       func()
	}{
		{"card", operationCreate, outcomeOK, func() { _, _ = of(healthy, domain.MethodCard).CreateSession(ctx, domain.SessionRequest{}) }},
		{"card", operationCreate, outcomeError, func() { _, _ = of(down, domain.MethodCard).CreateSession(ctx, domain.SessionRequest{}) }},
		{"card", operationQuery, "paid", func() { _, _ = of(healthy, domain.MethodCard).QueryStatus(ctx, domain.StatusQuery{}) }},
		{"card", operationQuery, outcomeError, func() { _, _ = of(down, domain.MethodCard).QueryStatus(ctx, domain.StatusQuery{}) }},
		{"card", operationRefund, outcomeOK, func() { _, _ = of(healthy, domain.MethodCard).Refund(ctx, domain.RefundRequest{}) }},
		{"vnpay", operationExpire, outcomeError, func() { _ = of(unconfigured, domain.MethodVNPay).ExpireSession(ctx, "ref") }},
		{"stub", operationWebhook, outcomeRejected, func() { webhook(healthy.StubWebhooks()) }},
		{"card", operationWebhook, outcomeError, func() { webhook(of(unconfigured, domain.MethodCard)) }},
	}
	for _, c := range cases {
		before := count(c.method, c.operation, c.outcome)
		c.call()
		if got := count(c.method, c.operation, c.outcome) - before; got != 1 {
			t.Errorf("%s %s %s: counted %v", c.method, c.operation, c.outcome, got)
		}
	}
}
