package http

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func sign(t *testing.T, secret, algorithm string, claims map[string]any) string {
	t.Helper()
	segment := func(v any) string {
		raw, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		return base64.RawURLEncoding.EncodeToString(raw)
	}
	body := segment(map[string]string{"alg": algorithm, "typ": "JWT"}) + "." + segment(claims)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(body))
	return body + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func TestOnlyAnAdminHoldingAValidTokenGetsThrough(t *testing.T) {
	const secret, issuer = "unit-test-secret-value", "user-service"
	admin := uuid.New()
	auth := NewAdminAuth(secret, issuer, []uuid.UUID{admin})
	claims := func(key string, value any) map[string]any {
		c := map[string]any{"iss": issuer, "sub": admin.String(), "exp": time.Now().Add(time.Hour).Unix()}
		if key != "" {
			c[key] = value
		}
		return c
	}
	bearer := func(key string, value any) string {
		return "Bearer " + sign(t, secret, "HS256", claims(key, value))
	}
	valid := sign(t, secret, "HS256", claims("", nil))
	parts := strings.Split(valid, ".")
	outsider := strings.Split(sign(t, secret, "HS256", claims("sub", uuid.NewString())), ".")
	unsigned := strings.Split(sign(t, secret, "none", claims("", nil)), ".")

	tests := []struct {
		name          string
		authorization string
		want          int
	}{
		{"admin", "Bearer " + valid, http.StatusNoContent},
		{"no header", "", http.StatusUnauthorized},
		{"another scheme", "Basic " + valid, http.StatusUnauthorized},
		{"signed with another secret", "Bearer " + sign(t, "some-other-secret-value", "HS256", claims("", nil)), http.StatusUnauthorized},
		{"unsigned token claiming alg none", "Bearer " + unsigned[0] + "." + unsigned[1] + ".", http.StatusUnauthorized},
		{"another algorithm in the header", "Bearer " + sign(t, secret, "HS512", claims("", nil)), http.StatusUnauthorized},
		{"payload swapped after signing", "Bearer " + outsider[0] + "." + parts[1] + "." + outsider[2], http.StatusUnauthorized},
		{"expired", bearer("exp", time.Now().Add(-time.Minute).Unix()), http.StatusUnauthorized},
		{"no expiry", bearer("exp", nil), http.StatusUnauthorized},
		{"not valid yet", bearer("nbf", time.Now().Add(time.Hour).Unix()), http.StatusUnauthorized},
		{"another issuer", bearer("iss", "someone-else"), http.StatusUnauthorized},
		{"subject that is not a user id", bearer("sub", "root"), http.StatusUnauthorized},
		{"signed-in user who is not an admin", bearer("sub", uuid.NewString()), http.StatusForbidden},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			reached := false
			handler := auth.Require(func(w http.ResponseWriter, _ *http.Request) {
				reached = true
				w.WriteHeader(http.StatusNoContent)
			})
			req := httptest.NewRequest(http.MethodGet, "/api/v1/analytics/users/x", nil)
			req.Header.Set("Authorization", tc.authorization)
			res := httptest.NewRecorder()

			handler(res, req)

			if res.Code != tc.want || reached != (tc.want == http.StatusNoContent) {
				t.Fatalf("status = %d, handler reached = %v, want %d", res.Code, reached, tc.want)
			}
		})
	}
}
