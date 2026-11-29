package http

import (
	"crypto"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

func segment(t *testing.T, v any) string {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return base64.RawURLEncoding.EncodeToString(raw)
}

func unsignedToken(t *testing.T, algorithm string, claims map[string]any) string {
	t.Helper()
	return segment(t, map[string]string{"alg": algorithm, "typ": "JWT"}) + "." + segment(t, claims)
}

func sign(t *testing.T, key *rsa.PrivateKey, algorithm string, claims map[string]any) string {
	t.Helper()
	body := unsignedToken(t, algorithm, claims)
	digest := sha256.Sum256([]byte(body))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	return body + "." + base64.RawURLEncoding.EncodeToString(signature)
}

func signWithPublicKeyAsSecret(t *testing.T, public *rsa.PublicKey, claims map[string]any) string {
	t.Helper()
	der, err := x509.MarshalPKIXPublicKey(public)
	if err != nil {
		t.Fatal(err)
	}
	body := unsignedToken(t, "HS256", claims)
	mac := hmac.New(sha256.New, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
	mac.Write([]byte(body))
	return body + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func newKey(t *testing.T) *rsa.PrivateKey {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	return key
}

func TestOnlyAnAdminHoldingAValidTokenGetsThrough(t *testing.T) {
	const issuer = "user-service"
	key, otherKey := newKey(t), newKey(t)
	admin := uuid.New()
	auth := NewAdminAuth(&key.PublicKey, issuer, []uuid.UUID{admin})
	signingKey := key
	claims := func(name string, value any) map[string]any {
		c := map[string]any{"iss": issuer, "sub": admin.String(), "exp": time.Now().Add(time.Hour).Unix()}
		if name != "" {
			c[name] = value
		}
		return c
	}
	bearer := func(name string, value any) string {
		return "Bearer " + sign(t, signingKey, "RS256", claims(name, value))
	}
	valid := sign(t, key, "RS256", claims("", nil))
	parts := strings.Split(valid, ".")
	outsider := strings.Split(sign(t, key, "RS256", claims("sub", uuid.NewString())), ".")
	unsigned := unsignedToken(t, "none", claims("", nil)) + "."

	tests := []struct {
		name          string
		authorization string
		want          int
	}{
		{"admin", "Bearer " + valid, http.StatusNoContent},
		{"no header", "", http.StatusUnauthorized},
		{"another scheme", "Basic " + valid, http.StatusUnauthorized},
		{"signed with another key", "Bearer " + sign(t, otherKey, "RS256", claims("", nil)), http.StatusUnauthorized},
		{"unsigned token claiming alg none", "Bearer " + unsigned, http.StatusUnauthorized},
		{"HMAC token keyed with the public key", "Bearer " + signWithPublicKeyAsSecret(t, &key.PublicKey, claims("", nil)), http.StatusUnauthorized},
		{"another algorithm in the header", "Bearer " + sign(t, key, "RS512", claims("", nil)), http.StatusUnauthorized},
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
