-- A template is a Word file with blanks in square brackets, or a PDF form whose own fields are the blanks.
ALTER TABLE form_templates ADD COLUMN file_type text NOT NULL DEFAULT 'docx' CHECK (file_type IN ('docx', 'pdf'));
ALTER TABLE form_templates RENAME COLUMN docx TO file_bytes;
