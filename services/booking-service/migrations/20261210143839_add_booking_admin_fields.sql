-- Down: ALTER TABLE bookings DROP COLUMN IF EXISTS checked_in_by, DROP COLUMN IF EXISTS checked_in_at, DROP COLUMN IF EXISTS cancel_note, DROP COLUMN IF EXISTS cancelled_by;
ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS cancelled_by  UUID,
    ADD COLUMN IF NOT EXISTS cancel_note   TEXT,
    ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS checked_in_by UUID;
