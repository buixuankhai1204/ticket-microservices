-- Down: ALTER TABLE bookings DROP COLUMN IF EXISTS payment_requested_at;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_requested_at TIMESTAMPTZ;
