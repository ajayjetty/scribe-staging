-- Which speaker label in the transcript is the clinician. A choice a person makes (or that came with the
-- visit), stored as a value. Code compares labels with it; it never guesses a speaker's role from words.
ALTER TABLE visits ADD COLUMN clinician_label text;
