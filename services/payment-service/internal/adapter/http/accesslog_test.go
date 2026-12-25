package http

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/buixuankhai1204/ticket-microservice-golang/services/payment-service/internal/platform/logger"
)

type capturingLogger struct{ lines []string }

func (c *capturingLogger) Info(msg string, args ...any) {
	c.lines = append(c.lines, fmt.Sprint(append([]any{msg}, args...)...))
}
func (c *capturingLogger) Warn(msg string, args ...any)  { c.Info(msg, args...) }
func (c *capturingLogger) Error(msg string, args ...any) { c.Info(msg, args...) }
func (c *capturingLogger) With(...any) logger.Logger     { return c }

func TestRequestLogCarriesNoSecretOrSignature(t *testing.T) {
	log := &capturingLogger{}
	handler := Chain(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	}), RequestID(), AccessLog(log))

	req := httptest.NewRequest(http.MethodPost,
		"/api/v1/payment-webhooks/vnpay?vnp_SecureHash=deadbeef&vnp_CardNumber=4111111111111111", strings.NewReader(`{"card":"4111111111111111"}`))
	req.Header.Set("Authorization", "Bearer eyJhbGciOi.secret.token")
	req.Header.Set("Stripe-Signature", "t=1,v1=sigvalue")
	handler.ServeHTTP(httptest.NewRecorder(), req)

	if len(log.lines) != 1 {
		t.Fatalf("want one access log line, got %d", len(log.lines))
	}
	for _, leaked := range []string{"deadbeef", "4111111111111111", "eyJhbGciOi", "sigvalue", "Bearer"} {
		if strings.Contains(log.lines[0], leaked) {
			t.Errorf("request log line leaks %q: %s", leaked, log.lines[0])
		}
	}
}
