-- no-transaction +migrate NoTransaction
-- Down: DROP INDEX CONCURRENTLY IF EXISTS bookings_open_event_id_created_at_idx;
-- Recovery: a failed build leaves an INVALID index that IF NOT EXISTS would skip, so DROP INDEX CONCURRENTLY IF EXISTS bookings_open_event_id_created_at_idx; before the retry. app::migrate runs that drop on start, so restarting the service rebuilds it.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_open_event_id_created_at_idx
    ON bookings (event_id, created_at, id)
    WHERE status IN ('pending', 'held', 'confirmed');
