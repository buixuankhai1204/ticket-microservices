ALTER TABLE renewal_attempts
    ADD COLUMN IF NOT EXISTS transient_failure_count INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS dunning_due_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS manual_retry_used BOOLEAN NOT NULL DEFAULT false;

UPDATE renewal_attempts
SET idempotency_key = idempotency_key || ':' || attempt_count
WHERE dunning_attempt_count > 0
  AND status IN ('failed_permanent', 'failed_retryable')
  AND idempotency_key = 'renew:' || subscription_id::text || ':' || period_end::text;
