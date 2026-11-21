-- What the words are: a conversation between people, or the clinician dictating the note themselves.
ALTER TABLE visits ADD COLUMN transcript_kind text NOT NULL DEFAULT 'conversation' CHECK (transcript_kind IN ('conversation', 'dictation'));
