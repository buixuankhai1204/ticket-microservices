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

type adminIDKey struct{}

func withAdminID(ctx context.Context, id uuid.UUID) context.Context {
	return context.WithValue(ctx, adminIDKey{}, id)
}

func AdminIDFrom(ctx context.Context) (uuid.UUID, bool) {
	id, ok := ctx.Value(adminIDKey{}).(uuid.UUID)
	return id, ok
}

type AdminAuth struct {
	key    *rsa.PublicKey
	issuer string
	admins map[uuid.UUID]struct{}
}

func NewAdminAuth(key *rsa.PublicKey, issuer string, adminIDs []uuid.UUID) *AdminAuth {
	admins := make(map[uuid.UUID]struct{}, len(adminIDs))
	for _, id := range adminIDs {
		admins[id] = struct{}{}
	}
	return &AdminAuth{key: key, issuer: issuer, admins: admins}
}

func (a *AdminAuth) Require(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID, ok := a.authenticate(r.Header.Get("Authorization"), time.Now())
		if !ok {
			w.Header().Set("WWW-Authenticate", "Bearer")
			writeError(w, http.StatusUnauthorized, "invalid or missing bearer token")
			return
		}
		if _, isAdmin := a.admins[userID]; !isAdmin {
			writeError(w, http.StatusForbidden, "admin access required")
			return
		}
		next(w, r.WithContext(withAdminID(r.Context(), userID)))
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

func (a *AdminAuth) authenticate(authorization string, now time.Time) (uuid.UUID, bool) {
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
