ALTER TABLE payments ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_failure_reason TEXT;

CREATE INDEX IF NOT EXISTS payments_refunding_idx ON payments (updated_at) WHERE refund_status = 'refunding';
CREATE INDEX IF NOT EXISTS payments_refund_failed_idx ON payments (id) WHERE refund_status = 'failed';
