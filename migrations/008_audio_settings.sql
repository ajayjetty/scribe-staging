-- Where in the recording each part of the transcript was said: a list of {at: place in the transcript, seconds}.
ALTER TABLE visits ADD COLUMN transcript_marks jsonb;

-- An organisation's own rules for recordings and its own word list for the transcriber.
--   never  the recording is dropped once its transcript is saved (the default)
--   days   kept for recording_keep_days days, then removed
--   keep   kept until someone removes it
ALTER TABLE orgs ADD COLUMN recording_policy text NOT NULL DEFAULT 'never' CHECK (recording_policy IN ('never', 'days', 'keep'));
ALTER TABLE orgs ADD COLUMN recording_keep_days integer CHECK (recording_keep_days IS NULL OR recording_keep_days BETWEEN 1 AND 3650);
ALTER TABLE orgs ADD CONSTRAINT orgs_keep_days_check CHECK ((recording_policy = 'days') = (recording_keep_days IS NOT NULL));
ALTER TABLE orgs ADD COLUMN vocabulary text NOT NULL DEFAULT '';
