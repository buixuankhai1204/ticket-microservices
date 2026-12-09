ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS subtotal_minor      BIGINT,
    ADD COLUMN IF NOT EXISTS discount_request_id UUID,
    ADD COLUMN IF NOT EXISTS discount_status     TEXT,
    ADD COLUMN IF NOT EXISTS discount_stars      BIGINT,
    ADD COLUMN IF NOT EXISTS discount_percent    INTEGER,
    ADD COLUMN IF NOT EXISTS discount_minor      BIGINT,
    ADD COLUMN IF NOT EXISTS discount_reason     TEXT;

ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_discount_check;

ALTER TABLE bookings ADD CONSTRAINT bookings_discount_check
    CHECK (
        discount_status IN ('pending', 'applied', 'rejected')
        AND subtotal_minor >= 0
        AND discount_stars >= 0
        AND discount_minor >= 0
        AND discount_percent BETWEEN 0 AND 100
    ) NOT VALID;
