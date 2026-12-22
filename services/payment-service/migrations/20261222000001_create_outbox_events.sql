CREATE TABLE IF NOT EXISTS outbox_events (
    id             UUID  PRIMARY KEY,
    aggregate_id   UUID  NOT NULL,
    aggregate_type TEXT  NOT NULL,
    event_type     TEXT  NOT NULL,
    payload        JSONB NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
