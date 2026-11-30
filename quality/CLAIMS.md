# README claims and their proof

Every numbered step and every bullet in `README.md` has a row here. The first column is how the item starts in the README. The second is what shows it: a test (the file, then the test's name in double quotes), a command, a file, or a plain statement that it is not proven.

`npm run check:claims` fails when a README item has no row, when a row matches no README item, when a file named here does not exist, or when a quoted test name is not in the test file named beside it. It cannot judge whether a test really proves the claim: a person reads that.

| README item starts | Proof |
|---|---|
| The clinician reviews and signs every note. | `tests/notes.test.ts` "is refused without the tick, for staff, and while a line is not found in the transcript"; `tests/paperwork.test.ts` "cannot be made from a note that is not signed: refused by the app and by the database" and "only a clinician approves, with the tick; an unapproved document cannot be exported" |
| Scribe gives no medical advice and makes no diagnosis. | A statement of what the software is for, not a measured fact. The prompt is held to it: `tests/model.test.ts` "the prompt tells the model to copy exact words and never to advise or diagnose". On a real model the 8 negative cases held once (`eval/negative.ts`); **not proven** on real conversations |
| Scribe is not a medical device. | A statement by the project, not something a test can show. `tests/wording.test.ts` "the documents a reader meets first all say the same things plainly" keeps it said |
| Scribe makes no claim of HIPAA compliance | `tests/wording.test.ts` "no claim of compliance or certification" |
| All demo data is made up. | The demo patients and visits are written in `server/demo/visits.ts` and the demo recordings are tones: `tests/audio.test.ts` "hands back each demo visit's made-up transcript for its demo recording, and the recordings are tones, not speech". That no real data is anywhere in the repository rests on how it was written; the name guard (`scripts/check-names.mjs`) has **not been run** with a real list |
| This is early software. | `quality/EVIDENCE.md`, `QUALITY-AUDIT.md`, `KNOWN_ISSUES.md` |
| Takes a visit. | `tests/audio.test.ts` "makes a visit whose transcript came from audio, drops the recording, and the note then traces like any other"; `tests/model.test.ts` "reads text and Word files, and refuses what it cannot read in plain words". With a real transcription server: **not proven**, only a fake server in `tests/audio.test.ts` "is sent the recording with the key, and its text comes back" |
| Drafts the note | `tests/notes.test.ts` "every line and fact of every recorded demo draft is found in its transcript, in every format"; `tests/formats.test.ts` "drafts with every line traced and placed in its own sections". The words lighting up on a click: by hand only, `docs/manual-test-runs/2026-11-21.md`. Drafting with a real model: 40 made-up visits, once, `eval/results/claude-opus-5-5-2026-11-22.md` |
| Checks its own draft. | `tests/notes.test.ts` "marks a line whose words are not in the transcript, and a fact too" and "is refused without the tick, for staff, and while a line is not found in the transcript"; shown to fail when broken: `quality/BREAKS.md` |
| Waits for the clinician. | `tests/notes.test.ts` "a signed note cannot be changed: not by the app, and not by a direct write to the database" and "a correction is a new version; the earlier one stays in force until the new one is signed" |
| Fills the paperwork | `tests/paperwork.test.ts` "fills a referral letter with a source on every blank"; `tests/pdf.test.ts` "fills from the signed note with a source on every field; the unmapped field blocks approval until a person types it"; `docs/examples/referral-letter.md` |
| Waits again. | `tests/paperwork.test.ts` "only a clinician approves, with the tick; an unapproved document cannot be exported"; `tests/quality.test.ts` "holds in the code: the only places that can open a connection are the model provider, the transcription provider and the database driver" |
| Suggests billing codes | `tests/paperwork.test.ts` "suggests codes only from the list and only with words that are in the signed note" |
| Self-hosted. | `docker-compose.yml` runs the app and its database and nothing else; `tests/quality.test.ts` "holds in the code: the only places that can open a connection are the model provider, the transcription provider and the database driver" |
| A wall between organisations. | `tests/wall.test.ts` "has a row rule, forced, on every table that carries an organisation", "refuses to write a row into another organisation" and "the walled role cannot bypass row rules and is not a superuser"; shown to fail when broken: `quality/BREAKS.md` |
| An audit trail. | `tests/http.test.ts` "works a visit from draft to signed note to approved download, with each step in the audit trail" and "the audit trail cannot be rewritten: no update, no delete, even from inside the organisation" |
| A yes that is enforced. | `tests/notes.test.ts` "a signed note cannot be changed: not by the app, and not by a direct write to the database"; `tests/paperwork.test.ts` "cannot be made from a note that is not signed: refused by the app and by the database" |
| Copy `.env.example` to `.env`. | `tests/quality.test.ts` "is refused without a session secret of your own, and allowed with one; demo mode needs none"; `scripts/check-settings.mjs` holds `.env.example` to the settings the code reads |
| Start it: `docker compose up -d`. | `.github/workflows/checks.yml` jobs `compose` (demo) and `real-use` (`scripts/ci-real-use.sh`, with `DEMO_MODE=0`) (hosted checks, last run 2026-11-29 and now off). Nobody has run it by hand |
| Create your organisation and first admin: | `scripts/ci-real-use.sh` runs this command in the container and signs in as that admin, (hosted checks, last run 2026-11-29 and now off) |
| Put the app behind your own https reverse proxy | `scripts/ci-real-use.sh` signs in over https through nginx with `TRUST_PROXY=1` and checks the session cookie is https only; `docker-compose.yml` publishes the app on `127.0.0.1` only |
| Sign in as the admin, add your clinicians and staff | `tests/http.test.ts` "reads the audit trail of their own organisation only, and adds a person who can then sign in"; `tests/pdf.test.ts` "is uploaded by an admin, shows its fields for mapping, and the map can be changed" |
| Read `SECURITY.md` and `KNOWN_ISSUES.md`. | `SECURITY.md`, `KNOWN_ISSUES.md`. Backup and restore: `UPGRADING.md`, run by `scripts/ci-real-use.sh` (hosted checks, last run 2026-11-29 and now off) |
| Start from a finished flow | `tests/http.test.ts` "works a visit from draft to signed note to approved download, with each step in the audit trail" |
| Change the note formats and record kinds in one file | `server/kinds.ts`, `server/paperwork.ts`; `tests/kinds.test.ts` holds each declared field to its column |
| Tests run with no key and no database server | `npm test` on a machine with neither; `.github/workflows/checks.yml` job `test` sets no model key |
| MIT: | `LICENSE`; the packages it installs: `THIRD_PARTY_NOTICES.md` |
| More: [docs/for-startups.md] | `docs/for-startups.md` |
| Self-hosted, with no call home. | `tests/quality.test.ts` "holds in the code: the only places that can open a connection are the model provider, the transcription provider and the database driver" |
| The wall between organisations is a database rule | `tests/wall.test.ts` "has a row rule, forced, on every table that carries an organisation" |
| The audit trail cannot be rewritten by the application's own database role. | `tests/http.test.ts` "the audit trail cannot be rewritten: no update, no delete, even from inside the organisation" |
| The model is your choice | `tests/model.test.ts` "knows a model on this machine or network from one outside"; `.env.example`. Anthropic has been run once on made-up visits (`eval/results/claude-opus-5-5-2026-11-22.md`). A local or OpenAI-compatible model: **not proven** |
| Read the code. | `server/wall.ts`, `server/approvals.ts` |
| More, including what is not there yet | `docs/for-enterprises.md` |
