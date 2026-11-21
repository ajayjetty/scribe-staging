-- Scribe schema. Every table of an organisation's data carries org_id and a row rule on it.
-- The app does its work as the role scribe_app, which cannot bypass the rules.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scribe_app') THEN
    CREATE ROLE scribe_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;
GRANT scribe_app TO CURRENT_USER;

-- The organisation this transaction works for. NULL when none was set, so nothing matches.
CREATE FUNCTION current_org_id() RETURNS integer LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.org_id', true), '')::integer $$;

CREATE TABLE app_secrets (name text PRIMARY KEY, value text NOT NULL);

CREATE TABLE orgs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  address text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  credentials text,
  role text NOT NULL CHECK (role IN ('admin', 'clinician', 'staff')),
  password_hash text NOT NULL,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);

CREATE TABLE patients (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  record_number text NOT NULL,
  given_name text NOT NULL,
  family_name text NOT NULL,
  date_of_birth date,
  sex text CHECK (sex IN ('female', 'male', 'other', 'not_stated')),
  phone text,
  insurer_name text,
  member_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, record_number)
);

CREATE TABLE visits (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  patient_id integer NOT NULL,
  clinician_id integer NOT NULL,
  visit_date date NOT NULL,
  visit_type text NOT NULL CHECK (visit_type IN ('office', 'telehealth', 'follow_up', 'annual', 'urgent', 'other')),
  reason text,
  transcript text NOT NULL,
  transcript_source text NOT NULL CHECK (transcript_source IN ('typed', 'file', 'audio')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, patient_id) REFERENCES patients(org_id, id),
  FOREIGN KEY (org_id, clinician_id) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id)
);

CREATE TABLE notes (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  visit_id integer NOT NULL,
  format text NOT NULL CHECK (format IN ('soap', 'hp', 'dap', 'progress')),
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'signed', 'replaced')),
  drafted_by text NOT NULL,
  signed_by integer,
  signed_at timestamptz,
  signed_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (visit_id, version),
  FOREIGN KEY (org_id, visit_id) REFERENCES visits(org_id, id),
  FOREIGN KEY (org_id, signed_by) REFERENCES users(org_id, id),
  CHECK ((status = 'draft') = (signed_by IS NULL)),
  CHECK ((status = 'draft') = (signed_at IS NULL)),
  CHECK ((status = 'draft') = (signed_hash IS NULL))
);

CREATE TABLE note_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  section text NOT NULL,
  position integer NOT NULL,
  text text NOT NULL,
  source text NOT NULL CHECK (source IN ('transcript', 'record', 'clinician', 'untraced')),
  source_start integer,
  source_end integer,
  source_words text,
  edited_by integer,
  edited_at timestamptz,
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, edited_by) REFERENCES users(org_id, id),
  CHECK ((source = 'transcript') = (source_start IS NOT NULL AND source_end IS NOT NULL))
);

CREATE TABLE medications (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  name text NOT NULL,
  dose_value numeric,
  dose_unit text CHECK (dose_unit IN ('mg', 'mcg', 'g', 'ml', 'units', 'tablet', 'puff', 'drop')),
  route text CHECK (route IN ('oral', 'topical', 'inhaled', 'injection', 'other')),
  frequency text,
  as_said text,
  source text NOT NULL CHECK (source IN ('transcript', 'record', 'clinician', 'untraced')),
  source_start integer,
  source_end integer,
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id) ON DELETE CASCADE
);

CREATE TABLE vitals (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('blood_pressure', 'heart_rate', 'temperature', 'respiratory_rate', 'oxygen_saturation', 'weight', 'height')),
  value numeric NOT NULL,
  value2 numeric,
  unit text NOT NULL CHECK (unit IN ('mmHg', 'bpm', 'F', 'C', 'breaths_per_min', 'percent', 'lb', 'kg', 'in', 'cm')),
  as_said text,
  source text NOT NULL CHECK (source IN ('transcript', 'record', 'clinician', 'untraced')),
  source_start integer,
  source_end integer,
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id) ON DELETE CASCADE
);

CREATE TABLE problems (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  description text NOT NULL,
  as_said text,
  source text NOT NULL CHECK (source IN ('transcript', 'record', 'clinician', 'untraced')),
  source_start integer,
  source_end integer,
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id) ON DELETE CASCADE
);

CREATE TABLE plan_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('referral', 'prior_authorization', 'follow_up', 'test', 'medication_change', 'instruction', 'other')),
  description text NOT NULL,
  target text,
  as_said text,
  source text NOT NULL CHECK (source IN ('transcript', 'record', 'clinician', 'untraced')),
  source_start integer,
  source_end integer,
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id) ON DELETE CASCADE
);

CREATE TABLE code_suggestions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  code_system text NOT NULL CHECK (code_system IN ('ICD-10-CM')),
  code text NOT NULL,
  description text NOT NULL,
  note_item_id integer,
  source_words text NOT NULL,
  state text NOT NULL DEFAULT 'suggested' CHECK (state IN ('suggested', 'accepted', 'rejected')),
  decided_by integer,
  decided_at timestamptz,
  UNIQUE (note_id, code),
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id),
  FOREIGN KEY (org_id, decided_by) REFERENCES users(org_id, id)
);

CREATE TABLE form_templates (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('referral_letter', 'prior_authorization_letter', 'patient_summary', 'other')),
  docx bytea NOT NULL,
  blank_map jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id)
);

CREATE TABLE documents (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  note_id integer NOT NULL,
  note_version integer NOT NULL,
  template_id integer NOT NULL,
  kind text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'out_of_date')),
  created_by integer NOT NULL,
  approved_by integer,
  approved_at timestamptz,
  approved_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, note_id) REFERENCES notes(org_id, id),
  FOREIGN KEY (org_id, template_id) REFERENCES form_templates(org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, approved_by) REFERENCES users(org_id, id),
  CHECK ((status = 'approved') = (approved_hash IS NOT NULL) OR status = 'out_of_date')
);

CREATE TABLE document_fields (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  document_id integer NOT NULL,
  token text NOT NULL,
  label text NOT NULL,
  field text,
  value text,
  source text NOT NULL CHECK (source IN ('record', 'note', 'clinician', 'untraced')),
  source_ref text,
  source_words text,
  edited_by integer,
  edited_at timestamptz,
  UNIQUE (document_id, token),
  FOREIGN KEY (org_id, document_id) REFERENCES documents(org_id, id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, edited_by) REFERENCES users(org_id, id)
);

CREATE TABLE audit_events (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  user_id integer,
  action text NOT NULL,
  subject_kind text,
  subject_id integer,
  detail text,
  address text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_org_at ON audit_events (org_id, at DESC);

-- A SIGNED NOTE CANNOT BE CHANGED. The only change a signed note takes is being replaced by a newer signed version.
CREATE FUNCTION notes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'A signed note cannot be removed.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'signed') THEN RAISE EXCEPTION 'A draft note can only stay a draft or be signed.'; END IF;
    IF NEW.status = 'signed' THEN
      IF NOT EXISTS (SELECT 1 FROM note_items i WHERE i.note_id = NEW.id) THEN RAISE EXCEPTION 'An empty note cannot be signed.'; END IF;
      IF EXISTS (SELECT 1 FROM note_items i WHERE i.note_id = NEW.id AND i.source = 'untraced')
         OR EXISTS (SELECT 1 FROM medications m WHERE m.note_id = NEW.id AND m.source = 'untraced')
         OR EXISTS (SELECT 1 FROM vitals v WHERE v.note_id = NEW.id AND v.source = 'untraced')
         OR EXISTS (SELECT 1 FROM problems p WHERE p.note_id = NEW.id AND p.source = 'untraced')
         OR EXISTS (SELECT 1 FROM plan_items p WHERE p.note_id = NEW.id AND p.source = 'untraced') THEN
        RAISE EXCEPTION 'A note with a line that was not found in the transcript cannot be signed. Edit or remove that line first.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'signed' AND NEW.status = 'replaced'
     AND (NEW.visit_id, NEW.format, NEW.version, NEW.drafted_by, NEW.signed_by, NEW.signed_at, NEW.signed_hash, NEW.org_id)
       = (OLD.visit_id, OLD.format, OLD.version, OLD.drafted_by, OLD.signed_by, OLD.signed_at, OLD.signed_hash, OLD.org_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'A signed note cannot be changed. Make a correction as a new version.';
END $$;
CREATE TRIGGER notes_guard BEFORE UPDATE OR DELETE ON notes FOR EACH ROW EXECUTE FUNCTION notes_guard();

CREATE FUNCTION note_part_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text; nid integer;
BEGIN
  nid := CASE WHEN TG_OP = 'DELETE' THEN OLD.note_id ELSE NEW.note_id END;
  SELECT status INTO st FROM notes WHERE id = nid;
  -- A draft being thrown away takes its parts with it; the note row is already gone then.
  IF st IS NOT NULL AND st <> 'draft' THEN RAISE EXCEPTION 'A signed note cannot be changed. Make a correction as a new version.'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER note_items_guard BEFORE INSERT OR UPDATE OR DELETE ON note_items FOR EACH ROW EXECUTE FUNCTION note_part_guard();
CREATE TRIGGER medications_guard BEFORE INSERT OR UPDATE OR DELETE ON medications FOR EACH ROW EXECUTE FUNCTION note_part_guard();
CREATE TRIGGER vitals_guard BEFORE INSERT OR UPDATE OR DELETE ON vitals FOR EACH ROW EXECUTE FUNCTION note_part_guard();
CREATE TRIGGER problems_guard BEFORE INSERT OR UPDATE OR DELETE ON problems FOR EACH ROW EXECUTE FUNCTION note_part_guard();
CREATE TRIGGER plan_items_guard BEFORE INSERT OR UPDATE OR DELETE ON plan_items FOR EACH ROW EXECUTE FUNCTION note_part_guard();

-- A DOCUMENT IS MADE FROM A SIGNED NOTE ONLY, and an approved document's blanks cannot be changed.
CREATE FUNCTION documents_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO st FROM notes WHERE id = NEW.note_id;
    IF st IS DISTINCT FROM 'signed' THEN RAISE EXCEPTION 'A document can only be made from a signed note.'; END IF;
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'A document starts as a draft.'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'out_of_date' THEN RAISE EXCEPTION 'This document is out of date and cannot be changed.'; END IF;
  IF OLD.status = 'approved' AND NEW.status = 'approved' THEN RAISE EXCEPTION 'An approved document cannot be changed.'; END IF;
  IF NEW.status = 'approved' THEN
    SELECT status INTO st FROM notes WHERE id = NEW.note_id;
    IF st IS DISTINCT FROM 'signed' THEN RAISE EXCEPTION 'The note this document was made from is no longer the current signed note.'; END IF;
    IF EXISTS (SELECT 1 FROM document_fields f WHERE f.document_id = NEW.id AND (f.value IS NULL OR btrim(f.value) = '' OR f.source = 'untraced')) THEN
      RAISE EXCEPTION 'A document with a blank still empty or a value with no source cannot be approved.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER documents_guard BEFORE INSERT OR UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION documents_guard();

CREATE FUNCTION document_fields_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text; did integer;
BEGIN
  did := CASE WHEN TG_OP = 'DELETE' THEN OLD.document_id ELSE NEW.document_id END;
  SELECT status INTO st FROM documents WHERE id = did;
  IF st IS NOT NULL AND st <> 'draft' THEN RAISE EXCEPTION 'An approved document cannot be changed.'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER document_fields_guard BEFORE INSERT OR UPDATE OR DELETE ON document_fields FOR EACH ROW EXECUTE FUNCTION document_fields_guard();

-- THE WALL. One rule per table: a row is visible and writable only inside its own organisation.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','patients','visits','notes','note_items','medications','vitals','problems','plan_items',
                           'code_suggestions','form_templates','documents','document_fields','audit_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY wall ON %I TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id())', t);
    IF t = 'audit_events' THEN
      EXECUTE format('GRANT SELECT, INSERT ON %I TO scribe_app', t);
    ELSE
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO scribe_app', t);
    END IF;
  END LOOP;
END $$;
ALTER TABLE orgs ENABLE ROW LEVEL SECURITY;
ALTER TABLE orgs FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON orgs TO scribe_app USING (id = current_org_id()) WITH CHECK (id = current_org_id());
GRANT SELECT, UPDATE ON orgs TO scribe_app;
-- app_secrets has no grant: the walled role cannot read it at all.
