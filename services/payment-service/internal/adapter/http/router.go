package http

import (
	"net/http"

	"github.com/prometheus/client_golang/prometheus/promhttp"
)

type Routes struct {
	Health   *HealthHandler
	StubPage *StubPageHandler
	Payments *PaymentHandler
	Webhooks *WebhookHandler
	Auth     *Auth
}

func NewRouter(health *HealthHandler, mw ...Middleware) http.Handler {
	return NewRouterWithRoutes(Routes{Health: health}, mw...)
}

func NewRouterWithStub(health *HealthHandler, stubPage *StubPageHandler, mw ...Middleware) http.Handler {
	return NewRouterWithRoutes(Routes{Health: health, StubPage: stubPage}, mw...)
}

func NewRouterWithRoutes(routes Routes, mw ...Middleware) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", routes.Health.Live)
	mux.HandleFunc("GET /readyz", routes.Health.Ready)
	mux.Handle("GET /metrics", promhttp.Handler())

	mux.HandleFunc("GET /api/v1/payment-webhooks/stub/{id}", routes.StubPage.Page)

	if routes.Webhooks != nil {
		mux.HandleFunc("GET /api/v1/payment-webhooks/vnpay", routes.Webhooks.VNPay)
		mux.HandleFunc("POST /api/v1/payment-webhooks/stripe", routes.Webhooks.Stripe)
		mux.HandleFunc("POST /api/v1/payment-webhooks/stub", routes.Webhooks.Stub)
	}

	if routes.Payments != nil {
		mux.HandleFunc("POST /api/v1/payments", routes.Auth.Require(routes.Payments.Create))
		mux.HandleFunc("GET /api/v1/payments/{id}", routes.Auth.Require(routes.Payments.Get))
		mux.HandleFunc("GET /api/v1/payments", routes.Auth.Require(routes.Payments.List))
	}

	return Chain(mux, mw...)
}
