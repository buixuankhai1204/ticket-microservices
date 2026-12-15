CREATE TABLE IF NOT EXISTS email_notifications (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID        NOT NULL,
    ticketed_event_id UUID        NOT NULL,
    kind              TEXT        NOT NULL CHECK (kind IN ('event_rescheduled')),
    source_event_id   UUID        NOT NULL,
    payload           JSONB       NOT NULL,
    status            TEXT        NOT NULL DEFAULT 'pending'
                                  CHECK (status IN ('pending', 'sent', 'skipped', 'withdrawn', 'failed')),
    attempts          INT         NOT NULL DEFAULT 0,
    next_attempt_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error        TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at           TIMESTAMPTZ,
    CONSTRAINT email_notifications_source_event_id_user_id_key UNIQUE (source_event_id, user_id)
);

CREATE INDEX IF NOT EXISTS email_notifications_pending_next_attempt_at_idx
    ON email_notifications (next_attempt_at)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS email_notifications_pending_ticketed_event_id_idx
    ON email_notifications (ticketed_event_id)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS email_notifications_failed_created_at_idx
    ON email_notifications (created_at)
    WHERE status = 'failed';

CREATE INDEX IF NOT EXISTS membership_bookings_confirmed_ticketed_event_id_idx
    ON membership_bookings (ticketed_event_id)
    WHERE status = 'confirmed';
