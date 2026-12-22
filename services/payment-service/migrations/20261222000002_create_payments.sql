CREATE TABLE IF NOT EXISTS payments (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id         UUID        NOT NULL,
    user_id            UUID        NOT NULL,
    ticketed_event_id  UUID        NOT NULL,
    amount_minor       BIGINT      NOT NULL CHECK (amount_minor >= 0),
    currency           TEXT        NOT NULL,
    method             TEXT        CHECK (method IN ('vnpay', 'card')),
    status             TEXT        NOT NULL CHECK (status IN ('payable', 'pending', 'succeeded', 'failed', 'cancelled', 'expired')),
    attempt            INT         NOT NULL CHECK (attempt >= 1),
    provider_ref       TEXT,
    failure_reason     TEXT,
    hold_expires_at    TIMESTAMPTZ,
    session_expires_at TIMESTAMPTZ,
    refund_status      TEXT        NOT NULL DEFAULT 'none' CHECK (refund_status IN ('none', 'pending', 'refunding', 'refunded', 'failed')),
    refund_attempts    INT         NOT NULL DEFAULT 0,
    next_refund_at     TIMESTAMPTZ,
    refund_ref         TEXT,
    reconcile_attempts INT         NOT NULL DEFAULT 0,
    next_check_at      TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT payments_booking_attempt_key UNIQUE (booking_id, attempt)
);

CREATE UNIQUE INDEX IF NOT EXISTS payments_one_live_attempt_per_booking
    ON payments (booking_id)
    WHERE status = 'pending' OR (status = 'succeeded' AND refund_status = 'none');

CREATE INDEX IF NOT EXISTS payments_user_created_idx ON payments (user_id, created_at, id);
CREATE INDEX IF NOT EXISTS payments_provider_ref_idx ON payments (provider_ref);
CREATE INDEX IF NOT EXISTS payments_next_refund_idx ON payments (next_refund_at) WHERE refund_status = 'pending';
CREATE INDEX IF NOT EXISTS payments_session_expires_idx ON payments (session_expires_at) WHERE status = 'pending';
