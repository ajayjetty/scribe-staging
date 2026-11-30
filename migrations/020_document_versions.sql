-- A document filled again keeps the earlier one, marked replaced. An earlier draft is replaced when the new one is
-- made; an approved one stays in force until the new one is approved. A replaced document is fixed, like one out of date.
ALTER TABLE documents DROP CONSTRAINT documents_status_check;
ALTER TABLE documents ADD CONSTRAINT documents_status_check CHECK (status IN ('draft', 'approved', 'out_of_date', 'replaced'));
ALTER TABLE documents DROP CONSTRAINT documents_check;
ALTER TABLE documents ADD CONSTRAINT documents_check
  CHECK ((status = 'approved') = (approved_hash IS NOT NULL) OR status IN ('out_of_date', 'replaced'));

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
  IF OLD.status = 'approved' AND NEW.status = 'approved' THEN RAISE EXCEPTION 'An approved document cannot be changed.'; END IF;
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

-- A replaced document keeps that status when its note is corrected later: it was already out of use.
CREATE OR REPLACE FUNCTION notes_replaced_marks_documents() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'signed' AND NEW.status = 'replaced' THEN
    UPDATE documents SET status = 'out_of_date' WHERE note_id = NEW.id AND status NOT IN ('out_of_date', 'replaced');
  END IF;
  RETURN NEW;
END $$;
