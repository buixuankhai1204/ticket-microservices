-- Down: ALTER TABLE bookings DROP COLUMN IF EXISTS reap_quarantined_at;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reap_quarantined_at TIMESTAMPTZ;
