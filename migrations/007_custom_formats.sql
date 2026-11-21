-- Note formats an organisation builds for itself. A note drafted in one keeps its own copy of the
-- definition (notes.format_def), so changing or removing a format later never changes an existing note.
CREATE TABLE note_formats (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  label text NOT NULL,
  sections jsonb NOT NULL,
  created_by integer NOT NULL,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id)
);
ALTER TABLE note_formats ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_formats FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON note_formats TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON note_formats TO scribe_app;

ALTER TABLE notes ADD COLUMN format_def jsonb;
ALTER TABLE notes DROP CONSTRAINT notes_format_check;
ALTER TABLE notes ADD CONSTRAINT notes_format_check CHECK (
  format IN ('soap', 'hp', 'dap', 'progress', 'primary_care', 'behavioral_health', 'orthopedics', 'pediatrics', 'physical_therapy')
  OR format ~ '^custom:[0-9]+$');
ALTER TABLE notes ADD CONSTRAINT notes_format_def_check CHECK ((format LIKE 'custom:%') = (format_def IS NOT NULL));
