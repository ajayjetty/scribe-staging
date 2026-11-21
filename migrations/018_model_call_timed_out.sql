-- A model call that ran out of time is recorded as that, apart from other failures.
-- Widens the list of failure kinds; rows already stored keep their kind.
ALTER TABLE model_calls DROP CONSTRAINT model_calls_failure_check;
ALTER TABLE model_calls ADD CONSTRAINT model_calls_failure_check CHECK (failure IN ('declined', 'unreadable', 'timed_out', 'other'));
