-- The specialists, payers and facilities an organisation writes to, as typed records letters are filled from.
CREATE TABLE recipients (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  kind text NOT NULL CHECK (kind IN ('specialist', 'payer', 'facility', 'other')),
  name text NOT NULL,
  specialty text,
  address text,
  phone text,
  fax text,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by integer,
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, removed_by) REFERENCES users(org_id, id)
);
ALTER TABLE recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipients FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON recipients TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON recipients TO scribe_app;
-- Which recipient a document was written to. The values themselves are kept on the document, so a later change to
-- the directory never changes a letter already made.
ALTER TABLE documents ADD COLUMN recipient_id integer;
ALTER TABLE documents ADD FOREIGN KEY (org_id, recipient_id) REFERENCES recipients(org_id, id);
