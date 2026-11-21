-- More kinds of document. The list lives in server/paperwork.ts (TEMPLATE_KINDS); a test fails if they differ.
ALTER TABLE form_templates DROP CONSTRAINT form_templates_kind_check;
ALTER TABLE form_templates ADD CONSTRAINT form_templates_kind_check CHECK (kind IN ('referral_letter', 'prior_authorization_letter', 'patient_summary',
  'work_or_school_note', 'results_letter', 'equipment_order', 'lab_requisition', 'records_request', 'other'));
