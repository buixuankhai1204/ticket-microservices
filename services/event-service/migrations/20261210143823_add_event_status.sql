-- Expand: event lifecycle status, cancel reason and status change time on events.
-- The running code ignores these columns; its inserts get status 'on_sale'.
-- The CHECK is added NOT VALID here and validated in 20261210143824_validate_event_status_check.sql.
-- Down path: DROP INDEX IF EXISTS events_status_created_at_idx;
--   ALTER TABLE events DROP CONSTRAINT IF EXISTS events_status_check,
--     DROP COLUMN IF EXISTS status_changed_at, DROP COLUMN IF EXISTS cancel_reason,
--     DROP COLUMN IF EXISTS status;
ALTER TABLE events
    ADD COLUMN IF NOT EXISTS status            TEXT NOT NULL DEFAULT 'on_sale',
    ADD COLUMN IF NOT EXISTS cancel_reason     TEXT,
    ADD COLUMN IF NOT EXISTS status_changed_at TIMESTAMPTZ;

ALTER TABLE events
    ADD CONSTRAINT events_status_check
        CHECK (status IN ('draft', 'on_sale', 'paused', 'cancelled')) NOT VALID;

CREATE INDEX IF NOT EXISTS events_status_created_at_idx ON events (status, created_at DESC);
