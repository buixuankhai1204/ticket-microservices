-- no-transaction +migrate NoTransaction
-- Down: DROP INDEX CONCURRENTLY IF EXISTS bookings_event_id_created_at_id_idx;
-- Recovery: a failed build leaves an INVALID index that IF NOT EXISTS would skip, so run DROP INDEX CONCURRENTLY IF EXISTS bookings_event_id_created_at_id_idx; before the retry.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bookings_event_id_created_at_id_idx
    ON bookings (event_id, created_at DESC, id DESC);
