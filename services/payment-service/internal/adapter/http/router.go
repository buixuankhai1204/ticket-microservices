package http

import (
	"net/http"

	"github.com/prometheus/client_golang/prometheus/promhttp"
)

func NewRouter(health *HealthHandler, mw ...Middleware) http.Handler {
	return NewRouterWithStub(health, nil, mw...)
}

func NewRouterWithStub(health *HealthHandler, stubPage *StubPageHandler, mw ...Middleware) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", health.Live)
	mux.HandleFunc("GET /readyz", health.Ready)
	mux.Handle("GET /metrics", promhttp.Handler())

	mux.HandleFunc("GET /api/v1/payment-webhooks/stub/{id}", stubPage.Page)

	return Chain(mux, mw...)
}
