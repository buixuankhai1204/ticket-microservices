package http

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
)

func signedToken(t *testing.T, key *rsa.PrivateKey, alg, claims string) string {
	t.Helper()
	seg := base64.RawURLEncoding.EncodeToString
	body := seg([]byte(fmt.Sprintf(`{"alg":%q,"typ":"JWT"}`, alg))) + "." + seg([]byte(claims))
	digest := sha256.Sum256([]byte(body))
	sig, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		t.Fatal(err)
	}
	return "Bearer " + body + "." + seg(sig)
}

func TestAuthReadsTheSubjectOnlyFromAValidUnexpiredTokenOfTheRightIssuerAndKey(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	other, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	user := uuid.New()
	future := time.Now().Add(time.Hour).Unix()
	past := time.Now().Add(-time.Hour).Unix()
	claims := func(iss, sub string, exp int64) string {
		return fmt.Sprintf(`{"iss":%q,"sub":%q,"exp":%d}`, iss, sub, exp)
	}

	tests := []struct {
		name   string
		header string
		want   int
	}{
		{"valid", signedToken(t, key, "RS256", claims("user-service", user.String(), future)), http.StatusOK},
		{"no header", "", http.StatusUnauthorized},
		{"expired", signedToken(t, key, "RS256", claims("user-service", user.String(), past)), http.StatusUnauthorized},
		{"other issuer", signedToken(t, key, "RS256", claims("someone", user.String(), future)), http.StatusUnauthorized},
		{"signed by another key", signedToken(t, other, "RS256", claims("user-service", user.String(), future)), http.StatusUnauthorized},
		{"subject is not a uuid", signedToken(t, key, "RS256", claims("user-service", "admin", future)), http.StatusUnauthorized},
		{"hs256 header", signedToken(t, key, "HS256", claims("user-service", user.String(), future)), http.StatusUnauthorized},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			var got uuid.UUID
			h := NewAuth(&key.PublicKey, "user-service").Require(func(w http.ResponseWriter, r *http.Request) {
				got, _ = UserIDFrom(r.Context())
			})
			req := httptest.NewRequest(http.MethodGet, "/api/v1/payments", nil)
			if tc.header != "" {
				req.Header.Set("Authorization", tc.header)
			}
			res := httptest.NewRecorder()
			h(res, req)
			if res.Code != tc.want {
				t.Fatalf("status %d, want %d", res.Code, tc.want)
			}
			if tc.want == http.StatusOK && got != user {
				t.Fatalf("subject %v, want %v", got, user)
			}
		})
	}
}
