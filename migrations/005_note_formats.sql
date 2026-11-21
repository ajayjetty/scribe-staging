-- More note formats. The list of formats lives in server/kinds.ts; this constraint follows it, and a test fails if they differ.
ALTER TABLE notes DROP CONSTRAINT notes_format_check;
ALTER TABLE notes ADD CONSTRAINT notes_format_check CHECK (format IN ('soap', 'hp', 'dap', 'progress', 'primary_care', 'behavioral_health', 'orthopedics', 'pediatrics', 'physical_therapy'));
