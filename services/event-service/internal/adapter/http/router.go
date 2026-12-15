package http

import (
	"net/http"

	httpSwagger "github.com/swaggo/http-swagger"

	"github.com/prometheus/client_golang/prometheus/promhttp"
)

func NewRouter(h *Handler, adminEvents *AdminEventsHandler, health *HealthHandler, admin *AdminAuth, mw ...Middleware) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", health.Live)
	mux.HandleFunc("GET /readyz", health.Ready)
	mux.Handle("GET /metrics", promhttp.Handler())

	mux.Handle("GET /swagger/", httpSwagger.WrapHandler)

	mux.HandleFunc("GET /api/v1/events", h.ListEvents)
	mux.HandleFunc("POST /api/v1/events", admin.Require(h.CreateEvent))
	mux.HandleFunc("GET /api/v1/events/{eventID}", h.GetEvent)
	mux.HandleFunc("GET /api/v1/events/{eventID}/seats", h.ListEventSeats)
	mux.HandleFunc("GET /api/v1/events/{eventID}/sections", h.ListEventSections)

	mux.HandleFunc("GET /api/v1/admin/events", admin.Require(adminEvents.ListEvents))
	mux.HandleFunc("GET /api/v1/admin/events/{eventID}", admin.Require(adminEvents.GetEvent))
	mux.HandleFunc("GET /api/v1/admin/events/{eventID}/summary", admin.Require(adminEvents.GetSummary))
	mux.HandleFunc("GET /api/v1/admin/events/{eventID}/history", admin.Require(adminEvents.ListHistory))
	mux.HandleFunc("PUT /api/v1/admin/events/{eventID}", admin.Require(adminEvents.UpdateEvent))
	mux.HandleFunc("POST /api/v1/admin/events/{eventID}/publish", admin.Require(adminEvents.PublishEvent))
	mux.HandleFunc("POST /api/v1/admin/events/{eventID}/pause", admin.Require(adminEvents.PauseEvent))
	mux.HandleFunc("POST /api/v1/admin/events/{eventID}/resume", admin.Require(adminEvents.ResumeEvent))
	mux.HandleFunc("POST /api/v1/admin/events/{eventID}/cancel", admin.Require(adminEvents.CancelEvent))

	return Chain(mux, mw...)
}
