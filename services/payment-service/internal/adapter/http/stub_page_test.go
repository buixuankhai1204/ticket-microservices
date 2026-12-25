package http

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
)

type fixedSigner struct{}

func (fixedSigner) Sign(id uuid.UUID, outcome string) string { return "sig-" + outcome }

func TestStubPageListsEverySignedOutcomeAndIs404WhenDisabledOrForABadId(t *testing.T) {
	id := uuid.New().String()
	tests := []struct {
		name   string
		h      *StubPageHandler
		path   string
		status int
	}{
		{"enabled", NewStubPageHandler(fixedSigner{}), "/api/v1/payment-webhooks/stub/" + id, 200},
		{"disabled", nil, "/api/v1/payment-webhooks/stub/" + id, 404},
		{"bad id", NewStubPageHandler(fixedSigner{}), "/api/v1/payment-webhooks/stub/not-a-uuid", 404},
	}
	for _, tc := range tests {
		router := NewRouterWithStub(NewHealthHandler(okPinger{}), tc.h)
		res := httptest.NewRecorder()
		router.ServeHTTP(res, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if res.Code != tc.status {
			t.Fatalf("%s: status %d", tc.name, res.Code)
		}
		if tc.status == 200 {
			body := res.Body.String()
			for _, want := range []string{"sig-succeed", "sig-fail", "sig-expire", id} {
				if !strings.Contains(body, want) {
					t.Errorf("page lacks %q", want)
				}
			}
		}
	}
}
