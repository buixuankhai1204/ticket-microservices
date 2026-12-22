package common

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"time"

	"github.com/google/uuid"
)

const JWTIssuer = "user-service"

func NewRSAKey() *rsa.PrivateKey {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		panic(err)
	}
	return key
}

func Bearer(key *rsa.PrivateKey, userID uuid.UUID) string {
	segment := base64.RawURLEncoding.EncodeToString
	body := segment([]byte(`{"alg":"RS256","typ":"JWT"}`)) + "." + segment(fmt.Appendf(nil,
		`{"iss":%q,"sub":%q,"exp":%d}`, JWTIssuer, userID.String(), time.Now().Add(time.Hour).Unix()))
	digest := sha256.Sum256([]byte(body))
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest[:])
	if err != nil {
		panic(err)
	}
	return "Bearer " + body + "." + segment(signature)
}
