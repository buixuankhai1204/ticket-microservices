package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

const minJWTSecretLength = 16

type Config struct {
	Port          int
	DatabaseURL   string
	DBMaxConns    int32
	ShutdownGrace time.Duration

	KafkaBrokers             []string
	KafkaBookingEventsTopic  string
	KafkaConsumerMaxAttempts int
	KafkaGroupSuffix         string

	SeatHoldTimeoutSecs    int
	SeatReaperIntervalSecs int

	JWTSecret         string
	JWTIssuer         string
	EventAdminUserIDs []uuid.UUID
}

func Load() (Config, error) {
	cfg := Config{
		Port:                     8082,
		DBMaxConns:               20,
		ShutdownGrace:            15 * time.Second,
		KafkaBookingEventsTopic:  "booking.events",
		KafkaConsumerMaxAttempts: 20,
		SeatHoldTimeoutSecs:      1800,
		SeatReaperIntervalSecs:   300,
		JWTIssuer:                "user-service",
	}

	if v := os.Getenv("PORT"); v != "" {
		p, err := strconv.Atoi(v)
		if err != nil {
			return Config{}, fmt.Errorf("invalid PORT %q: %w", v, err)
		}
		cfg.Port = p
	}

	cfg.DatabaseURL = os.Getenv("DATABASE_URL")
	if cfg.DatabaseURL == "" {
		return Config{}, fmt.Errorf("DATABASE_URL must be set")
	}

	if v := os.Getenv("DB_MAX_CONNS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n <= 0 {
			return Config{}, fmt.Errorf("invalid DB_MAX_CONNS %q", v)
		}
		cfg.DBMaxConns = int32(n)
	}

	brokers := os.Getenv("KAFKA_BROKERS")
	if brokers == "" {
		return Config{}, fmt.Errorf("KAFKA_BROKERS must be set")
	}
	for _, b := range strings.Split(brokers, ",") {
		if b = strings.TrimSpace(b); b != "" {
			cfg.KafkaBrokers = append(cfg.KafkaBrokers, b)
		}
	}
	if len(cfg.KafkaBrokers) == 0 {
		return Config{}, fmt.Errorf("KAFKA_BROKERS contained no usable entries")
	}

	if v := os.Getenv("KAFKA_BOOKING_EVENTS_TOPIC"); v != "" {
		cfg.KafkaBookingEventsTopic = v
	}

	cfg.KafkaGroupSuffix = os.Getenv("KAFKA_GROUP_SUFFIX")

	if v := os.Getenv("KAFKA_CONSUMER_MAX_ATTEMPTS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return Config{}, fmt.Errorf("invalid KAFKA_CONSUMER_MAX_ATTEMPTS %q", v)
		}
		cfg.KafkaConsumerMaxAttempts = n
	}

	if v := os.Getenv("SEAT_HOLD_TIMEOUT"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return Config{}, fmt.Errorf("invalid SEAT_HOLD_TIMEOUT %q", v)
		}
		cfg.SeatHoldTimeoutSecs = n
	}

	if v := os.Getenv("SEAT_REAPER_INTERVAL"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			return Config{}, fmt.Errorf("invalid SEAT_REAPER_INTERVAL %q", v)
		}
		cfg.SeatReaperIntervalSecs = n
	}

	cfg.JWTSecret = os.Getenv("JWT_SECRET")
	if len(cfg.JWTSecret) < minJWTSecretLength {
		return Config{}, fmt.Errorf("JWT_SECRET must be set to at least %d characters", minJWTSecretLength)
	}

	if v := os.Getenv("JWT_ISSUER"); v != "" {
		cfg.JWTIssuer = v
	}

	for _, raw := range strings.Split(os.Getenv("EVENT_ADMIN_USER_IDS"), ",") {
		if raw = strings.TrimSpace(raw); raw == "" {
			continue
		}
		id, err := uuid.Parse(raw)
		if err != nil {
			return Config{}, fmt.Errorf("invalid EVENT_ADMIN_USER_IDS entry %q: %w", raw, err)
		}
		cfg.EventAdminUserIDs = append(cfg.EventAdminUserIDs, id)
	}

	return cfg, nil
}
