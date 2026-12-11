ALTER TABLE bookings
    ADD COLUMN IF NOT EXISTS reap_quarantined_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS bookings_stale_pending_reaper_idx
    ON bookings (created_at, id)
    WHERE status = 'pending' AND reap_quarantined_at IS NULL;

CREATE INDEX IF NOT EXISTS bookings_expired_hold_reaper_idx
    ON bookings (hold_expires_at, id)
    WHERE status = 'held' AND reap_quarantined_at IS NULL;

CREATE INDEX IF NOT EXISTS bookings_open_event_reaper_idx
    ON bookings (event_id, created_at, id)
    WHERE status IN ('pending', 'held', 'confirmed') AND reap_quarantined_at IS NULL;
