-- When a signed note is replaced by a correction, every document made from it goes out of date in the same
-- step. The database does this itself, so it holds whichever code replaces the note, and so that only one
-- piece of application code (server/paperwork.ts) ever writes the documents table.
CREATE FUNCTION notes_replaced_marks_documents() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'signed' AND NEW.status = 'replaced' THEN
    UPDATE documents SET status = 'out_of_date' WHERE note_id = NEW.id AND status <> 'out_of_date';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER notes_replaced_marks_documents AFTER UPDATE ON notes FOR EACH ROW EXECUTE FUNCTION notes_replaced_marks_documents();
