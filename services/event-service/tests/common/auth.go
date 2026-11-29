package common

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"time"

	"github.com/google/uuid"
)

const (
	JWTSecret = "component-test-secret"
	JWTIssuer = "user-service"
)

var AdminID = uuid.MustParse("6f1c7a52-0d1e-4a6b-9a53-2f6d0c1b7e11")

func Bearer(secret string, userID uuid.UUID) string {
	segment := base64.RawURLEncoding.EncodeToString
	body := segment([]byte(`{"alg":"HS256","typ":"JWT"}`)) + "." + segment(fmt.Appendf(nil,
		`{"iss":%q,"sub":%q,"exp":%d}`, JWTIssuer, userID.String(), time.Now().Add(time.Hour).Unix()))
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(body))
	return "Bearer " + body + "." + segment(mac.Sum(nil))
}

func AdminBearer() string { return Bearer(JWTSecret, AdminID) }
