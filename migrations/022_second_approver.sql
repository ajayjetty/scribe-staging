-- An organisation can ask for a second clinician's yes on the document kinds it chooses. The rule in force when the
-- first clinician approves is kept on the document, so turning the rule off later never loosens one already waiting.
ALTER TABLE orgs ADD COLUMN second_approval_kinds text[] NOT NULL DEFAULT '{}';
ALTER TABLE documents ADD COLUMN needs_second boolean NOT NULL DEFAULT false;
ALTER TABLE documents ADD COLUMN second_approved_by integer;
ALTER TABLE documents ADD COLUMN second_approved_at timestamptz;
ALTER TABLE documents ADD FOREIGN KEY (org_id, second_approved_by) REFERENCES users(org_id, id);
ALTER TABLE documents ADD CONSTRAINT documents_second_is_another_person CHECK (second_approved_by IS NULL OR second_approved_by <> approved_by);
ALTER TABLE documents ADD CONSTRAINT documents_second_after_first CHECK (second_approved_by IS NULL OR needs_second);

CREATE OR REPLACE FUNCTION documents_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO st FROM notes WHERE id = NEW.note_id;
    IF st IS DISTINCT FROM 'signed' THEN RAISE EXCEPTION 'A document can only be made from a signed note.'; END IF;
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'A document starts as a draft.'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'out_of_date' THEN RAISE EXCEPTION 'This document is out of date and cannot be changed.'; END IF;
  IF OLD.status = 'replaced' THEN RAISE EXCEPTION 'This document was replaced and cannot be changed.'; END IF;
  -- An approved document can take one change: the second clinician's yes, when the rule asked for one, and nothing else.
  IF OLD.status = 'approved' AND NEW.status = 'approved' THEN
    IF OLD.needs_second AND OLD.second_approved_by IS NULL AND NEW.second_approved_by IS NOT NULL
       AND (to_jsonb(NEW) - 'second_approved_by' - 'second_approved_at') = (to_jsonb(OLD) - 'second_approved_by' - 'second_approved_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'An approved document cannot be changed.';
  END IF;
  IF OLD.status = 'approved' AND NEW.status = 'draft' THEN RAISE EXCEPTION 'An approved document cannot be changed.'; END IF;
  IF NEW.status = 'approved' THEN
    SELECT status INTO st FROM notes WHERE id = NEW.note_id;
    IF st IS DISTINCT FROM 'signed' THEN RAISE EXCEPTION 'The note this document was made from is no longer the current signed note.'; END IF;
    IF EXISTS (SELECT 1 FROM document_fields f WHERE f.document_id = NEW.id AND (f.value IS NULL OR btrim(f.value) = '' OR f.source = 'untraced')) THEN
      RAISE EXCEPTION 'A document with a blank still empty or a value with no source cannot be approved.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
