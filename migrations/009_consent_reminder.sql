-- The organisation's own words shown beside the record button. Scribe supplies no legal wording of its own.
ALTER TABLE orgs ADD COLUMN consent_reminder text NOT NULL DEFAULT 'Record only with the consent your organisation requires.';
