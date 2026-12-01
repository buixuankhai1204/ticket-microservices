-- Expand only. Down path: DROP INDEX bookings_held_expiry_idx; restore the three-status
-- check; ALTER TABLE bookings DROP COLUMN hold_expires_at.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS hold_expires_at TIMESTAMPTZ;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_status_check;

ALTER TABLE bookings ADD CONSTRAINT bookings_status_check
    CHECK (status IN ('pending', 'held', 'confirmed', 'cancelled')) NOT VALID;

CREATE INDEX IF NOT EXISTS bookings_held_expiry_idx
    ON bookings (hold_expires_at) WHERE status = 'held';
