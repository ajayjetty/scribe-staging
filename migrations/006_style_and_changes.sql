-- How a clinician likes their drafts written. It changes the wording asked of the model, never the source check.
ALTER TABLE users ADD COLUMN note_style text NOT NULL DEFAULT 'bullets' CHECK (note_style IN ('bullets', 'prose'));
ALTER TABLE users ADD COLUMN note_length text NOT NULL DEFAULT 'standard' CHECK (note_length IN ('brief', 'standard', 'detailed'));

-- What the draft said before the clinician touched it, so the changes made before signing can be shown.
-- drafted_text: the line as first drafted (empty for a line the clinician added).
-- draft_snapshot: every line of the draft as first written, as a list of {section, text}.
ALTER TABLE note_items ADD COLUMN drafted_text text;
ALTER TABLE notes ADD COLUMN draft_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb;
