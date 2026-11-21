-- A visit's recording, kept only when the organisation's server is set to keep recordings (KEEP_RECORDINGS=1).
CREATE TABLE recordings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  visit_id integer NOT NULL,
  file_name text NOT NULL,
  mime_type text,
  bytes bytea NOT NULL,
  transcribed_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, visit_id) REFERENCES visits(org_id, id)
);
ALTER TABLE recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE recordings FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON recordings TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, DELETE ON recordings TO scribe_app;

-- Which transcriber turned the recording into the transcript; empty for a typed or uploaded transcript.
ALTER TABLE visits ADD COLUMN transcribed_by text;
