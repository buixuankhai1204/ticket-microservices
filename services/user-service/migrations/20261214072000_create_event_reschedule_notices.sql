CREATE TABLE IF NOT EXISTS event_reschedule_notices (
    ticketed_event_id UUID        PRIMARY KEY,
    source_event_id   UUID        NOT NULL,
    payload           JSONB       NOT NULL,
    recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
