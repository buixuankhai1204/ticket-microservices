package http

import (
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
)

type userIDKey struct{}

func UserIDFrom(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(userIDKey{}).(uuid.UUID)
	return id, ok
}

type Auth struct {
	key    *rsa.PublicKey
	issuer string
}

func NewAuth(key *rsa.PublicKey, issuer string) *Auth {
	return &Auth{key: key, issuer: issuer}
}

func (a *Auth) Require(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, ok := a.authenticate(r.Header.Get("Authorization"), time.Now())
		if !ok {
			w.Header().Set("WWW-Authenticate", "Bearer")
			writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
			return
		}
		next(w, r.WithContext(context.WithValue(r.Context(), userIDKey{}, userID)))
	}
}

type tokenHeader struct {
	Algorithm string `json:"alg"`
}

type tokenClaims struct {
	Issuer    string   `json:"iss"`
	Subject   string   `json:"sub"`
	ExpiresAt *float64 `json:"exp"`
	NotBefore *float64 `json:"nbf"`
}

func (a *Auth) authenticate(authorization string, now time.Time) (uuid.UUID, bool) {
	scheme, token, found := strings.Cut(authorization, " ")
	if !found || !strings.EqualFold(scheme, "Bearer") || a.key == nil {
		return uuid.Nil, false
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return uuid.Nil, false
	}

	var header tokenHeader
	if !decodeSegment(parts[0], &header) || header.Algorithm != "RS256" {
		return uuid.Nil, false
	}

	signature, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return uuid.Nil, false
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if rsa.VerifyPKCS1v15(a.key, crypto.SHA256, digest[:], signature) != nil {
		return uuid.Nil, false
	}

	var claims tokenClaims
	if !decodeSegment(parts[1], &claims) || claims.Issuer != a.issuer {
		return uuid.Nil, false
	}
	seconds := float64(now.Unix())
	if claims.ExpiresAt == nil || *claims.ExpiresAt <= seconds {
		return uuid.Nil, false
	}
	if claims.NotBefore != nil && *claims.NotBefore > seconds {
		return uuid.Nil, false
	}

	userID, err := uuid.Parse(claims.Subject)
	if err != nil {
		return uuid.Nil, false
	}
	return userID, true
}

func decodeSegment(segment string, into any) bool {
	raw, err := base64.RawURLEncoding.DecodeString(segment)
	if err != nil {
		return false
	}
	return json.Unmarshal(raw, into) == nil
}
