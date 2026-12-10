-- no-transaction +migrate NoTransaction
-- Down: DROP INDEX CONCURRENTLY IF EXISTS bookings_open_event_id_idx;
-- Recovery: a failed build leaves an INVALID index that IF NOT EXISTS would skip, so run DROP INDEX CONCURRENTLY IF EXISTS bookings_open_event_id_idx; before the retry.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_open_event_id_idx
    ON bookings (event_id)
    WHERE status IN ('pending', 'held', 'confirmed');
