-- New table: the history of admin changes to an event, read newest first per event.
-- Additive and unseen by the running code. The (event_id, ...) index also covers the FK.
-- Down path: DROP TABLE IF EXISTS event_changes;
CREATE TABLE IF NOT EXISTS event_changes (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id       UUID        NOT NULL REFERENCES events (id) ON DELETE CASCADE,
    actor_id       UUID        NOT NULL,
    action         TEXT        NOT NULL
        CHECK (action IN ('created', 'updated', 'published', 'paused', 'resumed', 'cancelled')),
    from_status    TEXT,
    to_status      TEXT,
    reason         TEXT,
    changed_fields TEXT[]      NOT NULL DEFAULT '{}',
    occurred_at    TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS event_changes_event_id_occurred_at_id_idx
    ON event_changes (event_id, occurred_at DESC, id DESC);
