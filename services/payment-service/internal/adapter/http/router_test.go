package http

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type okPinger struct{}

func (okPinger) Ping(context.Context) error { return nil }

func TestRouterServesProbesAndMetricsAndLogsTheResponseRequestId(t *testing.T) {
	log := &capturingLogger{}
	router := NewRouter(NewHealthHandler(okPinger{}), RequestID(), AccessLog(log), Metrics())

	for _, path := range []string{"/healthz", "/readyz", "/metrics"} {
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, path, nil))
		if res.Code != http.StatusOK {
			t.Errorf("GET %s: status %d, want 200", path, res.Code)
		}
		id := res.Header().Get("X-Request-Id")
		last := log.lines[len(log.lines)-1]
		if id == "" || !strings.Contains(last, id) || !strings.Contains(last, path) {
			t.Errorf("GET %s: access log %q does not carry response request id %q", path, last, id)
		}
	}
}
