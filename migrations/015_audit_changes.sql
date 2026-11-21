-- What a change changed: for each field, the value before and the value after; and which request asked for it.
ALTER TABLE audit_events ADD COLUMN changes jsonb;
ALTER TABLE audit_events ADD COLUMN request_id text;
