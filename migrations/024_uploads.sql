-- A long recording arrives in parts, so a dropped connection costs one part and not the whole recording.
-- The parts' bytes are emptied as soon as the visit is saved, or a day after the upload began. The rows stay, with no audio.
CREATE TABLE uploads (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  created_by integer NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  total_bytes integer NOT NULL CHECK (total_bytes > 0),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  emptied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id)
);
CREATE TABLE upload_parts (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  upload_id integer NOT NULL,
  start_byte integer NOT NULL CHECK (start_byte >= 0),
  length integer NOT NULL CHECK (length > 0),
  bytes bytea NOT NULL,
  UNIQUE (upload_id, start_byte),
  FOREIGN KEY (org_id, upload_id) REFERENCES uploads(org_id, id)
);
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploads FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON uploads TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON uploads TO scribe_app;
ALTER TABLE upload_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_parts FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON upload_parts TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON upload_parts TO scribe_app;
