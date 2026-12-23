package provider

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/domain"
)

const (
	operationCreate  = "create_session"
	operationExpire  = "expire_session"
	operationQuery   = "query_status"
	operationRefund  = "refund"
	operationWebhook = "webhook"

	outcomeOK          = "ok"
	outcomeError       = "error"
	outcomeRejected    = "rejected"
	outcomeIgnored     = "ignored"
	outcomeUnsupported = "unsupported"
	outcomeCompleted   = "completed"

	stubMethodLabel = "stub"
)

var requestsTotal = promauto.NewCounterVec(
	prometheus.CounterOpts{
		Name: "payment_provider_requests_total",
		Help: "Payment provider calls and received webhooks, labeled by method, operation, and outcome.",
	},
	[]string{"method", "operation", "outcome"},
)

var possibleOutcomes = map[string][]string{
	operationCreate: {outcomeOK, outcomeError},
	operationExpire: {outcomeOK, outcomeUnsupported, outcomeCompleted, outcomeError},
	operationQuery: {string(domain.OutcomePaid), string(domain.OutcomeFailed), string(domain.OutcomeExpired),
		string(domain.OutcomePending), string(domain.OutcomeNoTransaction), outcomeError},
	operationRefund: {outcomeOK, outcomeError},
	operationWebhook: {string(domain.OutcomePaid), string(domain.OutcomeFailed), string(domain.OutcomeExpired),
		string(domain.OutcomePending), outcomeIgnored, outcomeRejected, outcomeError},
}

type instrumented struct {
	method string
	next   domain.PaymentProvider
}

func preregister(method string) {
	for operation, outcomes := range possibleOutcomes {
		for _, outcome := range outcomes {
			requestsTotal.WithLabelValues(method, operation, outcome)
		}
	}
}

func instrument(method string, next domain.PaymentProvider) domain.PaymentProvider {
	return instrumented{method: method, next: next}
}

func (i instrumented) count(operation, outcome string) {
	requestsTotal.WithLabelValues(i.method, operation, outcome).Inc()
}

func callOutcome(err error) string {
	switch {
	case err == nil:
		return outcomeOK
	case errors.Is(err, domain.ErrNotSupported):
		return outcomeUnsupported
	case errors.Is(err, domain.ErrSessionCompleted):
		return outcomeCompleted
	}
	return outcomeError
}

func (i instrumented) CreateSession(ctx context.Context, req domain.SessionRequest) (domain.Session, error) {
	session, err := i.next.CreateSession(ctx, req)
	i.count(operationCreate, callOutcome(err))
	return session, err
}

func (i instrumented) ExpireSession(ctx context.Context, providerRef string) error {
	err := i.next.ExpireSession(ctx, providerRef)
	i.count(operationExpire, callOutcome(err))
	return err
}

func (i instrumented) ParseWebhook(req domain.WebhookRequest, amountOf domain.AmountLookup) (domain.WebhookEvent, error) {
	event, err := i.next.ParseWebhook(req, amountOf)
	switch {
	case errors.Is(err, domain.ErrNotConfigured):
		i.count(operationWebhook, outcomeError)
	case err != nil:
		i.count(operationWebhook, outcomeRejected)
	case event.PaymentID == uuid.Nil:
		i.count(operationWebhook, outcomeIgnored)
	default:
		i.count(operationWebhook, string(event.Outcome))
	}
	return event, err
}

func (i instrumented) QueryStatus(ctx context.Context, q domain.StatusQuery) (domain.ProviderStatus, error) {
	status, err := i.next.QueryStatus(ctx, q)
	if err != nil {
		i.count(operationQuery, outcomeError)
	} else {
		i.count(operationQuery, string(status.Outcome))
	}
	return status, err
}

func (i instrumented) Refund(ctx context.Context, req domain.RefundRequest) (string, error) {
	ref, err := i.next.Refund(ctx, req)
	i.count(operationRefund, callOutcome(err))
	return ref, err
}
