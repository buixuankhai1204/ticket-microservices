ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_answered_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS payments_unanswered_closed_idx ON payments (session_expires_at)
    WHERE status IN ('cancelled', 'expired') AND provider_ref IS NOT NULL AND provider_answered_at IS NULL;
