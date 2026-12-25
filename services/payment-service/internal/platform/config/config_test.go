package config

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"os"
	"strings"
	"sync"
	"testing"
)

var publicKeyFile = sync.OnceValue(func() string {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		panic(err)
	}
	der, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
	if err != nil {
		panic(err)
	}
	f, err := os.CreateTemp("", "jwt-public-*.pem")
	if err != nil {
		panic(err)
	}
	defer f.Close()
	if err := pem.Encode(f, &pem.Block{Type: "PUBLIC KEY", Bytes: der}); err != nil {
		panic(err)
	}
	return f.Name()
})

func env(overrides map[string]string) func(string) string {
	base := map[string]string{
		"DATABASE_URL":        "postgres://payment@localhost/payment",
		"KAFKA_BROKERS":       "localhost:9092",
		"JWT_PUBLIC_KEY_FILE": publicKeyFile(),
	}
	for k, v := range overrides {
		base[k] = v
	}
	return func(k string) string { return base[k] }
}

func TestStubProviderModeIsRefusedInProduction(t *testing.T) {
	tests := []struct {
		name    string
		vars    map[string]string
		wantErr string
	}{
		{"stub in production", map[string]string{"PAYMENT_PROVIDER_MODE": "stub", "PAYMENT_ENV": "production"}, "PAYMENT_PROVIDER_MODE=stub is refused when PAYMENT_ENV=production"},
		{"stub in capitalised production", map[string]string{"PAYMENT_PROVIDER_MODE": "stub", "PAYMENT_ENV": " Production "}, "refused"},
		{"unknown mode", map[string]string{"PAYMENT_PROVIDER_MODE": "sandbox"}, "invalid PAYMENT_PROVIDER_MODE"},
		{"stub in development", map[string]string{"PAYMENT_PROVIDER_MODE": "stub", "PAYMENT_ENV": "development"}, ""},
		{"live in production", map[string]string{"PAYMENT_PROVIDER_MODE": "live", "PAYMENT_ENV": "production"}, ""},
		{"stripe key without webhook secret", map[string]string{"PAYMENT_PROVIDER_MODE": "live", "STRIPE_SECRET_KEY": "sk"}, "STRIPE_WEBHOOK_SECRET"},
		{"stripe webhook secret without key", map[string]string{"PAYMENT_PROVIDER_MODE": "live", "STRIPE_WEBHOOK_SECRET": "wh"}, "STRIPE_SECRET_KEY"},
		{"vnpay code without hash secret", map[string]string{"PAYMENT_PROVIDER_MODE": "live", "VNPAY_TMN_CODE": "T"}, "VNPAY_HASH_SECRET"},
		{"production defaults to live", map[string]string{"PAYMENT_ENV": "production"}, ""},
	}
	for _, tc := range tests {
		_, err := LoadFrom(env(tc.vars))
		switch {
		case tc.wantErr == "" && err != nil:
			t.Errorf("%s: unexpected error %v", tc.name, err)
		case tc.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tc.wantErr)):
			t.Errorf("%s: error %v, want it to contain %q", tc.name, err, tc.wantErr)
		}
	}
}

func TestStubProviderModeNeedsAStatedDevelopmentOrTestEnvironment(t *testing.T) {
	environments := []struct {
		name    string
		env     string
		refused bool
	}{
		{"unset", "", true},
		{"blank", "   ", true},
		{"production", "production", true},
		{"another name", "staging", true},
		{"short form", "dev", true},
		{"development", "development", false},
		{"test", "test", false},
		{"capitalised and padded", " Test ", false},
	}
	for _, tc := range environments {
		modes := []string{ProviderModeStub}
		if tc.env != "production" {
			modes = append(modes, "")
		}
		for _, mode := range modes {
			_, err := LoadFrom(env(map[string]string{"PAYMENT_ENV": tc.env, "PAYMENT_PROVIDER_MODE": mode}))
			switch {
			case !tc.refused && err != nil:
				t.Errorf("%s, mode %q: unexpected error %v", tc.name, mode, err)
			case tc.refused && (err == nil || !strings.Contains(err.Error(), "PAYMENT_PROVIDER_MODE=stub")):
				t.Errorf("%s, mode %q: error %v, want stub mode refused", tc.name, mode, err)
			}
		}
	}
}

func TestLiveProviderModeStartsWithoutAStatedEnvironment(t *testing.T) {
	if _, err := LoadFrom(env(map[string]string{"PAYMENT_PROVIDER_MODE": "live"})); err != nil {
		t.Fatalf("unexpected error %v", err)
	}
}

func TestProviderSecretsComeFromTheEnvironment(t *testing.T) {
	cfg, err := LoadFrom(env(map[string]string{
		"PAYMENT_ENV":           "development",
		"STRIPE_SECRET_KEY":     "sk_test_1",
		"STRIPE_WEBHOOK_SECRET": "whsec_1",
		"VNPAY_TMN_CODE":        "TMN1",
		"VNPAY_HASH_SECRET":     "hash1",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.StripeSecretKey != "sk_test_1" || cfg.StripeWebhookSecret != "whsec_1" || cfg.VNPayTmnCode != "TMN1" || cfg.VNPayHashSecret != "hash1" {
		t.Errorf("secrets not read from the environment: %+v", cfg)
	}
}

func TestProviderModeDefaultsToStubOutsideProductionAndLiveInIt(t *testing.T) {
	dev, err := LoadFrom(env(map[string]string{"PAYMENT_ENV": "development"}))
	if err != nil || dev.ProviderMode != ProviderModeStub {
		t.Errorf("development: mode %q err %v, want stub", dev.ProviderMode, err)
	}
	prod, err := LoadFrom(env(map[string]string{"PAYMENT_ENV": "Production"}))
	if err != nil || prod.ProviderMode != ProviderModeLive {
		t.Errorf("production: mode %q err %v, want live", prod.ProviderMode, err)
	}
}

func TestServiceRefusesToStartWithoutAJwtPublicKey(t *testing.T) {
	_, err := LoadFrom(env(map[string]string{"JWT_PUBLIC_KEY_FILE": ""}))
	if err == nil || !strings.Contains(err.Error(), "JWT_PUBLIC_KEY_FILE") {
		t.Fatalf("error %v, want it to name JWT_PUBLIC_KEY_FILE", err)
	}
}
