-- A dose change is one medication with two typed doses: the current one (dose_value, dose_unit, as_said) and the
-- new one, each with the words it came from. Rows already stored keep NULL here and read exactly as before.
ALTER TABLE medications ADD COLUMN new_dose_value numeric;
ALTER TABLE medications ADD COLUMN new_dose_unit text CHECK (new_dose_unit IN ('mg', 'mcg', 'g', 'ml', 'units', 'tablet', 'puff', 'drop'));
ALTER TABLE medications ADD COLUMN new_as_said text;
ALTER TABLE medications ADD COLUMN new_source_start integer;
ALTER TABLE medications ADD COLUMN new_source_end integer;
