-- Down: DROP TABLE IF EXISTS event_closures;
CREATE TABLE IF NOT EXISTS event_closures (
    event_id    UUID        PRIMARY KEY,
    reason      TEXT        NOT NULL,
    closed_at   TIMESTAMPTZ NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
