# For enterprises

Scribe is built to run inside your walls. This page says what it does today, what it does not, and what stays your responsibility. It makes no claim of any compliance or certification.

## What you can verify by reading the code

| Question | Answer | Where |
|---|---|---|
| Where does patient data go? | Nowhere, unless you configure a hosted model or transcriber. Every page states which is in use and whether anything leaves the server | `server/model/`, `server/transcribe/` |
| Can one organisation see another's data? | No. Row rules in the database, forced, on every table that holds an organisation's data, with no off switch | `migrations/`, `server/wall.ts`, `tests/wall.test.ts` |
| Who did what? | Sign-ins, views, drafts, edits, signatures, approvals and downloads are recorded. The application's working database role can add and read these rows, never change or remove them | `server/audit.ts` |
| Can a note change after signing? | No. The database refuses it. A correction is a new signed version, and documents made from the old one go out of date | `migrations/001_init.sql` |
| Can software approve its own output? | No. Only a clinician signs a note or approves a document | `server/approvals.ts` |
| Is model output trusted? | No. Each line's source words are looked for in the transcript by code; a line that fails blocks signing | `server/provenance.ts` |
| Does it call home? | No. There is no telemetry | search the code for `fetch(` |

## The administrative work it takes off staff

- Referral letters, prior-authorization letters and patient visit summaries, filled from the signed note into your own Word templates, each blank with its source.
- Suggested ICD-10-CM codes, shown as suggestions with the note's words, decided by a person.
- A walk-through with real output: `docs/use-cases/referral-coordinator.md`.

## What is not there yet

Stated plainly so your review does not have to find it: single sign-on, a second sign-in factor, password reset, encryption at rest inside the app, retention and deletion tools, connection to a record system, live recording, PDF forms, and proof of the Docker compose path. Each has a month in `ROADMAP.md` and tasks in `TASKS.md`. The full list is `KNOWN_ISSUES.md`.

## What stays yours

Hosting, network controls, backups, disk encryption, identity, policies, agreements with any vendor you send data to, clinical review of output, and your compliance programme.

## How to evaluate it in an afternoon

1. `npm install`, `npm run demo`, then follow `MANUAL_TEST.md` with the made-up data.
2. Run `npm test`, then run the same tests on your own PostgreSQL: `TEST_DATABASE_URL=... npm run test:postgres`.
3. Read `migrations/001_init.sql` and `server/wall.ts`. They are short.
4. Point it at a model on your network and draft the made-up visits again.
