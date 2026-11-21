-- NOTHING DELETES A USER'S ROWS. Removing a line or a typed fact from a draft marks it (who, when) and
-- it can be put back. The role the app works as loses the right to delete from every table, so this is
-- held by the database and not only by the code.

ALTER TABLE note_items ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by integer;
ALTER TABLE medications ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by integer;
ALTER TABLE vitals ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by integer;
ALTER TABLE problems ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by integer;
ALTER TABLE plan_items ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by integer;

DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('REVOKE DELETE ON %I FROM scribe_app', t);
  END LOOP;
END $$;

-- Signing looks only at what is still in the note: a removed line neither counts as content nor blocks.
CREATE OR REPLACE FUNCTION notes_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'A signed note cannot be removed.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'signed') THEN RAISE EXCEPTION 'A draft note can only stay a draft or be signed.'; END IF;
    IF NEW.status = 'signed' THEN
      IF NOT EXISTS (SELECT 1 FROM note_items i WHERE i.note_id = NEW.id AND i.removed_at IS NULL) THEN RAISE EXCEPTION 'An empty note cannot be signed.'; END IF;
      IF EXISTS (SELECT 1 FROM note_items i WHERE i.note_id = NEW.id AND i.removed_at IS NULL AND i.source = 'untraced')
         OR EXISTS (SELECT 1 FROM medications m WHERE m.note_id = NEW.id AND m.removed_at IS NULL AND m.source = 'untraced')
         OR EXISTS (SELECT 1 FROM vitals v WHERE v.note_id = NEW.id AND v.removed_at IS NULL AND v.source = 'untraced')
         OR EXISTS (SELECT 1 FROM problems p WHERE p.note_id = NEW.id AND p.removed_at IS NULL AND p.source = 'untraced')
         OR EXISTS (SELECT 1 FROM plan_items p WHERE p.note_id = NEW.id AND p.removed_at IS NULL AND p.source = 'untraced') THEN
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
