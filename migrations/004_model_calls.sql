-- One row per call to a model: who, when, for what, which model, how big, how long, whether it worked.
-- Never the content: there is no column that could hold a transcript, a note or a model's answer.
CREATE TABLE model_calls (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  user_id integer NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('draft', 'plain', 'codes')),
  model text NOT NULL,
  left_server boolean NOT NULL,
  input_chars integer NOT NULL,
  output_chars integer,
  ok boolean NOT NULL,
  failure text CHECK (failure IN ('declined', 'unreadable', 'other')),
  tries integer NOT NULL DEFAULT 1,
  ms integer NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, user_id) REFERENCES users(org_id, id)
);
CREATE INDEX model_calls_org_at ON model_calls (org_id, at DESC);
ALTER TABLE model_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE model_calls FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON model_calls TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT ON model_calls TO scribe_app;

-- An organisation's own ceiling on model calls in a calendar month. Empty: no ceiling.
ALTER TABLE orgs ADD COLUMN monthly_model_call_limit integer CHECK (monthly_model_call_limit IS NULL OR monthly_model_call_limit >= 0);
