CREATE TABLE IF NOT EXISTS memberships (
    user_id          UUID        PRIMARY KEY,
    balance          BIGINT      NOT NULL DEFAULT 0,
    qualifying_stars BIGINT      NOT NULL DEFAULT 0 CHECK (qualifying_stars >= 0),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS membership_bookings (
    booking_id        UUID PRIMARY KEY,
    user_id           UUID NOT NULL,
    ticketed_event_id UUID NOT NULL,
    status            TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS membership_bookings_user_id_ticketed_event_id_status_idx
    ON membership_bookings (user_id, ticketed_event_id, status);

CREATE TABLE IF NOT EXISTS star_redemptions (
    request_id UUID   PRIMARY KEY,
    booking_id UUID   NOT NULL,
    user_id    UUID   NOT NULL,
    stars      BIGINT,
    status     TEXT   NOT NULL CHECK (status IN ('redeemed', 'rejected', 'released'))
);

CREATE UNIQUE INDEX IF NOT EXISTS star_redemptions_redeemed_booking_id_key
    ON star_redemptions (booking_id)
    WHERE status = 'redeemed';

CREATE INDEX IF NOT EXISTS star_redemptions_booking_id_idx
    ON star_redemptions (booking_id);

CREATE TABLE IF NOT EXISTS star_transactions (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID        NOT NULL,
    booking_id        UUID        NOT NULL,
    ticketed_event_id UUID,
    kind              TEXT        NOT NULL CHECK (kind IN ('earned', 'revoked', 'redeemed', 'refunded')),
    stars             BIGINT      NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS star_transactions_user_id_created_at_id_idx
    ON star_transactions (user_id, created_at DESC, id);
