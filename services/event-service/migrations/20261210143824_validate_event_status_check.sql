-- Validate events_status_check, added NOT VALID in 20261210143823_add_event_status.sql.
-- Every existing row holds the default 'on_sale', so the scan finds no violation.
-- VALIDATE takes SHARE UPDATE EXCLUSIVE, so reads, inserts and FOR KEY SHARE locks keep running.
-- Down path: nothing of its own; the constraint is dropped by 20261210143823's down path.
ALTER TABLE events VALIDATE CONSTRAINT events_status_check;
