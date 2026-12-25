package config

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/hex"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

const (
	ProviderModeStub = "stub"
	ProviderModeLive = "live"
	EnvDevelopment   = "development"
	EnvTest          = "test"
	EnvProduction    = "production"
)

type Config struct {
	Port          int
	DatabaseURL   string
	DBMaxConns    int32
	ShutdownGrace time.Duration

	KafkaBrokers             []string
	KafkaBookingEventsTopic  string
	KafkaPaymentEventsTopic  string
	KafkaConsumerMaxAttempts int
	KafkaGroupSuffix         string

	Env          string
	ProviderMode string
	Currency     string
	ReturnURL    string

	StripeSecretKey     string
	StripeWebhookSecret string
	VNPayTmnCode        string
	VNPayHashSecret     string
	VNPayPayURL         string
	VNPayAPIURL         string

	PublicURL      string
	StubSecret     string
	StubFailCreate bool
	StubRefundMode string
	StubQueryMode  string

	RefundInterval    time.Duration
	RefundBatchSize   int
	RefundMaxAttempts int
	RefundStaleAfter  time.Duration

	ReconcileInterval  time.Duration
	ReconcileBatchSize int

	JWTPublicKey *rsa.PublicKey
	JWTIssuer    string

	TrustProxyHeaders bool
}

func Load() (Config, error) {
	return LoadFrom(os.Getenv)
}

func LoadFrom(getenv func(string) string) (Config, error) {
	cfg := Config{
		Port:                     8087,
		DBMaxConns:               20,
		ShutdownGrace:            15 * time.Second,
		KafkaBookingEventsTopic:  "booking.events",
		KafkaPaymentEventsTopic:  "payment.events",
		KafkaConsumerMaxAttempts: 20,
		Currency:                 "VND",
		JWTIssuer:                "user-service",
		RefundInterval:           15 * time.Second,
		RefundBatchSize:          20,
		RefundMaxAttempts:        8,
		RefundStaleAfter:         5 * time.Minute,
		ReconcileInterval:        30 * time.Second,
		ReconcileBatchSize:       20,
	}

	if v := getenv("PORT"); v != "" {
		p, err := strconv.Atoi(v)
		if err != nil {
			return Config{}, fmt.Errorf("invalid PORT %q: %w", v, err)
		}
		cfg.Port = p
	}

	cfg.DatabaseURL = getenv("DATABASE_URL")
	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL must be set")
	}

	if v := getenv("DB_MAX_CONNS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n <= 0 {
			return Config{}, fmt.Errorf("invalid DB_MAX_CONNS %q", v)
		}
		cfg.DBMaxConns = int32(n)
	}

	for _, b := range strings.Split(getenv("KAFKA_BROKERS"), ",") {
		if b = strings.TrimSpace(b); b != "" {
			cfg.KafkaBrokers = append(cfg.KafkaBrokers, b)
		}
	}
	if len(cfg.KafkaBrokers) == 0 {
		return Config{}, fmt.Errorf("KAFKA_BROKERS must be set")
	}

	cfg.KafkaGroupSuffix = getenv("KAFKA_GROUP_SUFFIX")

	if v := getenv("KAFKA_BOOKING_EVENTS_TOPIC"); v != "" {
		cfg.KafkaBookingEventsTopic = v
	}
	if v := getenv("KAFKA_PAYMENT_EVENTS_TOPIC"); v != "" {
		cfg.KafkaPaymentEventsTopic = v
	}
	if v := getenv("KAFKA_CONSUMER_MAX_ATTEMPTS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return Config{}, fmt.Errorf("invalid KAFKA_CONSUMER_MAX_ATTEMPTS %q", v)
		}
		cfg.KafkaConsumerMaxAttempts = n
	}

	cfg.Env = strings.TrimSpace(getenv("PAYMENT_ENV"))
	cfg.ProviderMode = strings.TrimSpace(getenv("PAYMENT_PROVIDER_MODE"))
	if cfg.ProviderMode == "" {
		cfg.ProviderMode = ProviderModeStub
		if cfg.isProduction() {
			cfg.ProviderMode = ProviderModeLive
		}
	}
	if v := getenv("PAYMENT_CURRENCY"); v != "" {
		cfg.Currency = v
	}
	cfg.ReturnURL = getenv("PAYMENT_RETURN_URL")

	cfg.StripeSecretKey = getenv("STRIPE_SECRET_KEY")
	cfg.StripeWebhookSecret = getenv("STRIPE_WEBHOOK_SECRET")
	cfg.VNPayTmnCode = getenv("VNPAY_TMN_CODE")
	cfg.VNPayHashSecret = getenv("VNPAY_HASH_SECRET")
	cfg.VNPayPayURL = getenv("VNPAY_PAY_URL")
	cfg.VNPayAPIURL = getenv("VNPAY_API_URL")

	cfg.PublicURL = getenv("PAYMENT_PUBLIC_URL")
	if cfg.PublicURL == "" {
		cfg.PublicURL = "http://localhost:8000"
	}
	cfg.StubSecret = getenv("PAYMENT_STUB_SECRET")
	if cfg.StubSecret == "" {
		cfg.StubSecret = randomSecret()
	}
	cfg.StubFailCreate = strings.EqualFold(strings.TrimSpace(getenv("PAYMENT_STUB_FAIL_CREATE")), "true")

	cfg.StubRefundMode = strings.ToLower(strings.TrimSpace(getenv("PAYMENT_STUB_REFUND_MODE")))
	switch cfg.StubRefundMode {
	case "", "transient", "permanent":
	default:
		return Config{}, fmt.Errorf("invalid PAYMENT_STUB_REFUND_MODE %q: want transient or permanent", cfg.StubRefundMode)
	}
	cfg.StubQueryMode = strings.ToLower(strings.TrimSpace(getenv("PAYMENT_STUB_QUERY_MODE")))
	switch cfg.StubQueryMode {
	case "", "paid", "failed", "unreachable":
	default:
		return Config{}, fmt.Errorf("invalid PAYMENT_STUB_QUERY_MODE %q: want paid, failed or unreachable", cfg.StubQueryMode)
	}
	if v := getenv("PAYMENT_RECONCILE_INTERVAL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil || d <= 0 {
			return Config{}, fmt.Errorf("invalid PAYMENT_RECONCILE_INTERVAL %q", v)
		}
		cfg.ReconcileInterval = d
	}
	if v := getenv("PAYMENT_REFUND_INTERVAL"); v != "" {
		d, err := time.ParseDuration(v)
		if err != nil || d <= 0 {
			return Config{}, fmt.Errorf("invalid PAYMENT_REFUND_INTERVAL %q", v)
		}
		cfg.RefundInterval = d
	}
	if v := getenv("PAYMENT_REFUND_MAX_ATTEMPTS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return Config{}, fmt.Errorf("invalid PAYMENT_REFUND_MAX_ATTEMPTS %q", v)
		}
		cfg.RefundMaxAttempts = n
	}

	key, err := loadRSAPublicKey(getenv("JWT_PUBLIC_KEY_FILE"))
	if err != nil {
		return Config{}, fmt.Errorf("JWT_PUBLIC_KEY_FILE: %w", err)
	}
	cfg.JWTPublicKey = key
	if v := getenv("JWT_ISSUER"); v != "" {
		cfg.JWTIssuer = v
	}

	cfg.TrustProxyHeaders = strings.EqualFold(strings.TrimSpace(getenv("PAYMENT_TRUST_PROXY_HEADERS")), "true")

	if err := cfg.validateProviderMode(); err != nil {
		return Config{}, err
	}

	return cfg, nil
}

func (c Config) validateProviderMode() error {
	switch c.ProviderMode {
	case ProviderModeStub:
		if c.isProduction() {
			return fmt.Errorf("PAYMENT_PROVIDER_MODE=stub is refused when PAYMENT_ENV=production")
		}
		if !c.allowsStub() {
			return fmt.Errorf("PAYMENT_PROVIDER_MODE=stub needs PAYMENT_ENV=development or test, got %q", c.Env)
		}
	case ProviderModeLive:
		return c.validateLiveSecrets()
	default:
		return fmt.Errorf("invalid PAYMENT_PROVIDER_MODE %q: want stub or live", c.ProviderMode)
	}
	return nil
}

func (c Config) validateLiveSecrets() error {
	if (c.StripeSecretKey != "") != (c.StripeWebhookSecret != "") {
		return fmt.Errorf("STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must both be set when Stripe is configured")
	}
	if c.VNPayTmnCode != "" && c.VNPayHashSecret == "" {
		return fmt.Errorf("VNPAY_HASH_SECRET must be set when VNPAY_TMN_CODE is set")
	}
	return nil
}

func (c Config) isProduction() bool {
	return strings.EqualFold(c.Env, EnvProduction)
}

func (c Config) allowsStub() bool {
	return strings.EqualFold(c.Env, EnvDevelopment) || strings.EqualFold(c.Env, EnvTest)
}

func randomSecret() string {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}
