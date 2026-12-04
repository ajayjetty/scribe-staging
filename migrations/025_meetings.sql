-- Roadmap item 17: a call or meeting notes drafted into tasks, follow-ups and record updates.
-- Nothing is applied on its own: each item is proposed, then accepted or dropped by a person.
CREATE TABLE meetings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  kind text NOT NULL CHECK (kind IN ('huddle', 'phone_call', 'staff_meeting', 'other')),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  held_on date NOT NULL,
  transcript text NOT NULL CHECK (length(transcript) BETWEEN 1 AND 400000),
  drafted_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, created_by) REFERENCES users(org_id, id)
);
-- The patients a person linked to the meeting. Scribe never guesses who a patient is.
CREATE TABLE meeting_patients (
  org_id integer NOT NULL REFERENCES orgs(id),
  meeting_id integer NOT NULL,
  patient_id integer NOT NULL,
  PRIMARY KEY (meeting_id, patient_id),
  FOREIGN KEY (org_id, meeting_id) REFERENCES meetings(org_id, id),
  FOREIGN KEY (org_id, patient_id) REFERENCES patients(org_id, id)
);
CREATE TABLE meeting_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  meeting_id integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('task', 'follow_up', 'record_update')),
  text text NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  assignee_id integer,
  due_on date,
  patient_id integer,
  -- A record update changes one field of the patient record, from the value shown to the new value.
  field text CHECK (field IN ('phone', 'insurer_name', 'member_id')),
  old_value text,
  new_value text CHECK (length(new_value) <= 200),
  quote text NOT NULL,
  quote_start integer,
  quote_end integer,
  source text NOT NULL CHECK (source IN ('transcript', 'untraced')),
  state text NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed', 'accepted', 'dropped')),
  decided_by integer,
  decided_at timestamptz,
  UNIQUE (org_id, id),
  CHECK ((kind = 'record_update') = (field IS NOT NULL AND new_value IS NOT NULL)),
  CHECK ((state = 'proposed') = (decided_by IS NULL)),
  FOREIGN KEY (org_id, meeting_id) REFERENCES meetings(org_id, id),
  FOREIGN KEY (org_id, assignee_id) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, patient_id) REFERENCES patients(org_id, id),
  FOREIGN KEY (org_id, decided_by) REFERENCES users(org_id, id)
);
-- The clinic's task list: accepted tasks and follow-ups. Never deleted; marked done or dropped.
CREATE TABLE tasks (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id integer NOT NULL REFERENCES orgs(id),
  item_id integer NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('task', 'follow_up')),
  text text NOT NULL,
  assignee_id integer,
  due_on date,
  patient_id integer,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'done', 'dropped')),
  closed_by integer,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, item_id) REFERENCES meeting_items(org_id, id),
  FOREIGN KEY (org_id, assignee_id) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, patient_id) REFERENCES patients(org_id, id),
  FOREIGN KEY (org_id, closed_by) REFERENCES users(org_id, id)
);

-- The yes is enforced here as well as in the app.
CREATE FUNCTION meeting_item_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state <> 'proposed' THEN
      RAISE EXCEPTION 'A meeting item that was accepted or dropped cannot be changed.';
    END IF;
    IF NEW.meeting_id <> OLD.meeting_id OR NEW.org_id <> OLD.org_id OR NEW.kind <> OLD.kind THEN
      RAISE EXCEPTION 'A meeting item cannot move.';
    END IF;
  END IF;
  IF NEW.state = 'accepted' THEN
    IF NEW.source = 'untraced' THEN
      RAISE EXCEPTION 'An item whose words are not found in the transcript cannot be accepted.';
    END IF;
    IF NEW.kind = 'record_update' AND NEW.patient_id IS NULL THEN
      RAISE EXCEPTION 'A record update needs a patient before it is accepted.';
    END IF;
  END IF;
  IF NEW.patient_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM meeting_patients mp WHERE mp.meeting_id = NEW.meeting_id AND mp.patient_id = NEW.patient_id
  ) THEN
    RAISE EXCEPTION 'An item can name only a patient linked to its meeting.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER meeting_items_guard BEFORE INSERT OR UPDATE ON meeting_items FOR EACH ROW EXECUTE FUNCTION meeting_item_guard();

CREATE FUNCTION task_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NOT EXISTS (
    SELECT 1 FROM meeting_items i WHERE i.id = NEW.item_id AND i.state = 'accepted' AND i.kind = NEW.kind
  ) THEN
    RAISE EXCEPTION 'A task comes only from an accepted item of the same kind.';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.state <> 'open' THEN
      RAISE EXCEPTION 'A closed task cannot be changed.';
    END IF;
    IF NEW.text <> OLD.text OR NEW.item_id <> OLD.item_id OR NEW.kind <> OLD.kind THEN
      RAISE EXCEPTION 'Only a task''s state, assignee and due date change.';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tasks_guard BEFORE INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION task_guard();

ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetings FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON meetings TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON meetings TO scribe_app;
ALTER TABLE meeting_patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_patients FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON meeting_patients TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT ON meeting_patients TO scribe_app;
ALTER TABLE meeting_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_items FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON meeting_items TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON meeting_items TO scribe_app;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY wall ON tasks TO scribe_app USING (org_id = current_org_id()) WITH CHECK (org_id = current_org_id());
GRANT SELECT, INSERT, UPDATE ON tasks TO scribe_app;

-- A meeting draft is a model call of its own kind.
ALTER TABLE model_calls DROP CONSTRAINT model_calls_purpose_check;
ALTER TABLE model_calls ADD CONSTRAINT model_calls_purpose_check CHECK (purpose IN ('draft', 'plain', 'codes', 'meeting'));
