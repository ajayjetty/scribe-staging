# Plan: Meeting to tasks (roadmap item 17)

Status: built on `v2-work`, 2026-12-04, marked "early, re-verify at V2".

**What changed from the plan while building.** Medications and problems in Scribe belong to a visit's note, and a signed note never changes, so a record update changes only the patient record: phone, insurer and member id. A medication or problem change said in a meeting is drafted as a follow-up for the clinician. Assignee and patient are chosen by id from lists the model is given, and code drops any id not on them. A due date is set by the person accepting, never by the model.

## What it does

A clinic has calls and meetings that are not visits: a care-team huddle, a phone call with a patient or a family member, a call from a pharmacy, a staff meeting. Somebody takes notes, or the call is recorded. Today those notes sit in a notebook and the work in them is done from memory.

Meeting to tasks takes a recording or typed notes and drafts three lists:

1. **Tasks.** Something a named person in the clinic should do: what, who, by when if said.
2. **Follow-ups.** Something to check again later about a patient: what, which patient, when if said.
3. **Record updates.** A change to a patient's record that was said in the meeting: a new phone number, a new insurer or member id, a medication stopped or a dose changed, a new problem. Each one is a proposed change to one field of one record, shown as "was" and "becomes".

Every item carries the exact words it came from, like a note line does. An item whose words are not found in the transcript is marked and cannot be accepted until a person fixes or removes it.

Nothing happens on its own. A person reads the drafts and accepts, edits or drops each one. An accepted task or follow-up goes on the clinic's task list. An accepted record update changes the record only at that moment, by the person's hand, and the audit trail keeps who, when, the old value, the new value and the quote.

## What it does not do

- It gives no medical advice and makes no diagnosis. It copies what was said into lists.
- It sends nothing: no message, no email, no calendar invite. A task is a row on a list in Scribe.
- It does not change a signed note. A medication change from a call becomes a record update on the patient's medication list; the signed note of an earlier visit stays as it was.
- It does not guess who a patient is. A meeting is linked to patients a person picks. A record update names one of those patients; an update about a patient who was not picked is shown but cannot be accepted until a person picks the patient.

## Data (migration 025)

All tables carry `org_id` with the forced row rule, like every other table ("the wall"). The app role keeps no DELETE.

- `meetings`: id, org, kind (`huddle`, `phone_call`, `staff_meeting`, `other`), title, held on, created by, transcript (from a recording through the existing upload and transcription path, or typed or pasted notes), status (`draft`, `reviewed`), patient ids linked by a person (`meeting_patients`).
- `meeting_items`: id, org, meeting, kind (`task`, `follow_up`, `record_update`), text, assignee (a user of the org, or blank), due date (only when a date was said), patient (one of the linked ones, or blank), quote, quote start and end, source (`transcript` or `untraced`), state (`proposed`, `accepted`, `dropped`), decided by, decided at.
- For `record_update`: target kind (`patient`, `medication`, `problem`), target id (blank for a new medication or problem), field (from `KINDS`, checked against the declared fields), old value as shown, new value.
- `tasks`: id, org, from item, text, assignee, due, patient, state (`open`, `done`), done by, done at. A task can be marked done; it is never deleted, only marked dropped.

Database guards, like the note and document guards:

- An item cannot be accepted while its source is `untraced`.
- A record update cannot be accepted without a patient, and its field must be one the kind declares.
- An accepted or dropped item cannot be changed.

## Drafting

- One model call through the existing single model path (`check-one-model-path` stays green), with a new prompt: copy exact words, list only what was said, no advice, a date only when a date was said, a number only when it is in its own quote (the same rule as notes).
- The answer is checked with zod, then each quote goes through `locate()` and `figuresNotIn()`, the same provenance as notes. A record update's new value must appear in its own quote.
- The demo has made-up meetings with a fake model answer, like the demo visits, so it works with no key.

## Screens

- `/meetings`: list, and "New meeting" (record, upload, or paste notes; pick the patients).
- `/meetings/:id`: the transcript on the left; the three lists on the right; click an item to light up its words. Accept, edit or drop each item. Record updates show "was" and "becomes" and say which record they change.
- `/tasks`: open tasks, mine first; mark done. Each task links back to its meeting and quote.

## Who may do what

- Staff and clinicians may create meetings and accept tasks and follow-ups.
- A record update that changes a medication or a problem is accepted by a clinician only. A change to a phone number, insurer or member id may be accepted by staff. These are new entries in `APPROVALS` (`accept_record_update`), so the closed list and its test change together.

## Tests (written first)

- Every item of every demo meeting is found in its transcript.
- An untraced item cannot be accepted: refused by the app and by the database.
- A record update changes the record only on accept; the audit event holds old value, new value and quote; dropping changes nothing.
- A medication record update cannot be accepted by staff.
- A record update for an unlinked patient cannot be accepted until a patient is picked.
- The wall: another organisation's meetings, items and tasks cannot be read or written.
- A number or date in an item that is not in its quote marks the item untraced.
- The prompt says copy exact words and never advise or diagnose.

## Steps (each one committed and pushed)

1. This plan.
2. Migration 025 with guards, `KINDS` entries, wall test.
3. Drafting: prompt, schema, provenance, demo meetings, tests.
4. Accept, edit, drop; record updates applied with the audit trail; approvals entry; tests.
5. Screens: meetings, meeting review, tasks; HTTP tests.
6. Docs: README bullet and its `quality/CLAIMS.md` row, STATUS, a use case in `docs/use-cases`.

## Open for the owner

- Whether staff may accept phone, insurer and member id changes, or a clinician only. The plan says staff may; one line to change.
- A real-model check of meeting drafting is a paid run, so it waits for the owner's yes. Until then it is proven on the fake model only, and the docs say so.
