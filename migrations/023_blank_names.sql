-- What an admin calls each blank of a template, for the people who fill it. A blank with no name here keeps its own words.
ALTER TABLE form_templates ADD COLUMN blank_names jsonb NOT NULL DEFAULT '{}'::jsonb;
