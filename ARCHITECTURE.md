# Architecture

One page for an engineer who has to find things. `DESIGN.md` says why; this says where. Every path below exists: `npm run check:paths` fails if one does not.

Scribe is one Node process that renders HTML on the server, and one PostgreSQL database. There is no client build, no queue and no second service. A model and a speech-to-text server are optional and are reached over HTTP.

## Where a request enters

1. `server/index.ts` starts the process: it checks the settings (`server/env.ts`), opens the database (`server/db.ts`), runs the files in `migrations/`, loads made-up demo data if asked, and listens.
2. `server/app.ts` builds the web app: a request id, security headers, the session, and the error handler that turns every failure into a plain page.
3. `server/auth.ts` turns the session cookie into a signed-in person, or sends them to sign in, and checks the CSRF token on every form.
4. The routes are in `server/routes/`: `server/routes/visits.ts` (patients, visits, recordings), `server/routes/notes.ts` (draft, edit, sign, correct, export), `server/routes/paperwork.ts` (documents and codes), `server/routes/admin.ts` (templates, people, settings, the audit trail), `server/routes/account.ts` (password and drafting style). `server/routes/context.ts` gives each of them the same small set of helpers.
5. A route checks who is asking, then calls a function in one of the modules below, inside one database transaction opened by `server/wall.ts`.
6. The answer is HTML from `server/views/pages.ts` inside the frame in `server/views/layout.ts`. The pages never touch the database.

## Where data is stored

Everything is in PostgreSQL. With no `DATABASE_URL` the same SQL runs on an in-process PostgreSQL kept on disk, which is what the tests and the no-Docker demo use.

- **The schema** is the numbered files in `migrations/`, run in order at start. A released migration is never edited.
- **The wall between organisations** is in `server/wall.ts`: every request's transaction switches to a role with no rights of its own and sets the organisation it may see; row rules in the database do the rest. `tests/wall.test.ts` proves it for every table.
- **One file writes each table.** `quality/write-paths.json` is the list, and the build fails if another file writes one:
  - `server/people.ts`: organisations, sign-ins, their settings
  - `server/visits.ts`: patients and visits
  - `server/notes.ts`: notes, their lines, and the typed facts (medicines, vitals, problems, plan items)
  - `server/paperwork.ts`: templates, documents and their blanks
  - `server/codes.ts`: code suggestions
  - `server/recordings.ts`: kept recordings
  - `server/formats.ts`: an organisation's own note formats
  - `server/audit.ts`: the audit trail
  - `server/modelCalls.ts`: the log of model calls
- **The shape of a record** (which fields, which types) is declared once in `server/kinds.ts`; a test holds each declared field to the real column type.
- **Where words came from** is checked by `server/provenance.ts`: a line's quoted words must be found in the transcript, or the line is marked and the note cannot be signed.
- **What needs a person's yes** is the closed list in `server/approvals.ts`.

## Where the model is called

- `server/model/types.ts` says what a model is asked for and the shape it must answer in.
- `server/model/llm.ts` is the only file that reaches a drafting model: the Anthropic SDK, or one HTTP call to a server that speaks the chat completions protocol. It also holds the prompts.
- `server/model/standin.ts` is the stand-in used when no model is set. It is not a model: it replays recorded drafts for the made-up demo visits and refuses anything else.
- `server/model/index.ts` picks one from the settings.
- The app calls a model in one way: through `logged` in `server/modelCalls.ts`, which records the call's size, time, tokens and cost and holds the monthly ceiling. The call sites are in `server/routes/notes.ts` and `server/routes/paperwork.ts`. `quality/model-paths.json` and a build check keep it so.
- Speech to text is `server/transcribe/index.ts` (one HTTP call, or a stand-in that knows only the demo recordings). Caption files are read by `server/transcribe/captions.ts`.
- Every model answer is checked by code before it is kept: its shape by the schema, its source words by `server/provenance.ts`.

## Documents

- Word templates are filled by `server/engine/docx.ts` and built by `server/docxBuild.ts`; PDF forms by `server/pdfForms.ts`; plain PDFs are drawn by `server/pdfText.ts`.
- The files in `server/engine/` were copied from the OpenJetty engine and stand alone: they import nothing from the rest of Scribe.

## Checks

- Tests are in `tests/`; `tests/helpers.ts` builds a fresh database for each file. `tests/structure.test.ts` enforces the import boundaries described above.
- The build checks are the `check-*.mjs` files in `scripts/`, each with its reviewed list in `quality/`. `npm run verify` runs all of them and every test; `.github/workflows/checks.yml` runs the same on each push, then the tests again on a real PostgreSQL, then `docker compose up`.
- `quality/EVIDENCE.md` is the record of what has been proven and how.

## Running it

- The server log is one line of JSON per event, written by `server/log.ts`. It never carries content. A failed request's line has the request id that the person was shown on the error page and that is stored on the audit rows of that request.
- `/healthz` answers 200 while the database answers and 503 when it does not.
- Settings are read in `server/env.ts` only, listed in `.env.example`, and passed to the container by `docker-compose.yml`. `UPGRADING.md` says how an upgrade works.
