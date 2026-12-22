package http

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestOnlyAShortPlainInboundRequestIdIsReused(t *testing.T) {
	longest := strings.Repeat("a", 128)
	tests := []struct {
		inbound string
		reused  bool
	}{
		{"8e217c49-7d08-4400-bdc7-6ac4f0b14377", true},
		{"verify.obs_001", true},
		{longest, true},
		{longest + "a", false},
		{"two words", false},
		{`x","level":"ERROR`, false},
		{"café", false},
		{"", false},
	}
	for _, tc := range tests {
		seen := ""
		handler := RequestID()(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
			seen = RequestIDFromContext(r.Context())
		}))
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.Header.Set("X-Request-Id", tc.inbound)
		res := httptest.NewRecorder()

		handler.ServeHTTP(res, req)

		_, err := uuid.Parse(seen)
		if reused := seen == tc.inbound; reused != tc.reused || (!tc.reused && err != nil) || res.Header().Get("X-Request-Id") != seen {
			t.Errorf("inbound %q: request id %q, want reused = %v or a generated uuid", tc.inbound, seen, tc.reused)
		}
	}
}
