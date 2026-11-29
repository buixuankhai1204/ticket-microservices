package common

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

const JWTIssuer = "user-service"

var AdminID = uuid.MustParse("6f1c7a52-0d1e-4a6b-9a53-2f6d0c1b7e11")

var JWTKey = sync.OnceValue(NewRSAKey)

func NewRSAKey() *rsa.PrivateKey {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		panic(err)
	}
	return key
}

func PublicKeyFile(t testing.TB) string {
	t.Helper()
	der, err := x509.MarshalPKIXPublicKey(&JWTKey().PublicKey)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "jwt-public.pem")
	block := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der})
	if err := os.WriteFile(path, block, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func ReadPrivateKey(path string) (*rsa.PrivateKey, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	block, _ := pem.Decode(raw)
	if block == nil {
		return nil, errors.New("not a PEM file")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, err
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("not an RSA private key")
	}
	return key, nil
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

func AdminBearer() string { return Bearer(JWTKey(), AdminID) }
