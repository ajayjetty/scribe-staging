# Status

Updated after every finished task, so another person, account or AI can continue from this repository alone.

Last update: 2026-11-21. 52 of 200 tasks ticked, each with evidence below. Quality now outranks task count.

## What this is

Scribe: a free, open-source (MIT) AI scribe for healthcare that also fills the paperwork after the visit. The clinician reviews and signs every note. Read `README.md`, then `DESIGN.md`.

This repository is a PRIVATE staging copy. Nothing is published. Publishing is the owner's decision.

## How to run it

```bash
npm install
```

```bash
npm run demo
```

Open http://localhost:3000. The sign-in page lists the made-up demo sign-ins.

```bash
npm test
```

Tests need no key, no network and no database server. To run them on a real PostgreSQL server: `TEST_DATABASE_URL=postgres://user@localhost:5432/postgres npm run test:postgres`.

## Done

- Design (`DESIGN.md`), schema with a wall between organisations, sign-in, three roles, audit trail.
- Note drafting in four formats with the source of every line, clinician edit and signature, corrections as new versions.
- Paperwork from the signed note: referral letter, prior-authorization letter, patient visit summary, suggested billing codes. One made-up example of each in `docs/examples/`, produced by the real flow and pinned by tests.
- Recording upload with a pluggable transcriber (stand-in, or any server with the OpenAI audio API). Recordings are dropped once transcribed unless the server is set to keep them. Tasks 1 to 5.
- Use-case walk-throughs (`docs/use-cases/`), pages for startups and for enterprises, and a draft launch post (`docs/launch-post-draft.md`, not published). Tasks 8 to 11.
- Password change (ends every other session), patient and visit editing, typed facts edited in place. Tasks 12 to 14.
- A larger made-up clinic (`npm run seed:large`), a print view, a signed note as a Word file with the source of every line, first blog draft. Tasks 17 to 20.
- Model failures handled with one retry and plain messages, a model call log that never holds content, a monthly ceiling an admin sets (tasks 25, 27, 28). Five specialty note formats, nine in all (task 29). A list of clinician statements the note did not use (task 34).
- Evaluation set of 40 made-up visits and a runner (`npm run eval`); the stand-in's baseline is in `eval/results/` (tasks 23, 24).
- Long visits drafted in parts (task 26). A clinician's drafting style, drafting one section again, and a view of what changed before signing (tasks 31 to 33). Blog draft 2 and the clinician review protocol (tasks 35, 36).
- Note formats an organisation builds for itself (task 30). January is complete except tasks 21 and 22, which are blocked.
- Audio, second pass: caption files, times on note lines, naming speakers before drafting, an organisation word list, rules for keeping recordings with hourly removal, one transcription at a time, transcript correction before drafting (tasks 38, 40, 45, 47, 48, 49, 50).
- Recording in the browser with pause, resume and discard, and the organisation's own reminder beside the button (tasks 41, 42).
- Dictation mode (task 44), blog draft 3 (task 52), an example from recording to note (task 53).
- PDF forms as templates: the form's text fields are the blanks, mapped and filled with a source each, approved and downloaded as the PDF (tasks 54, 55).
- A Word letter as a plain PDF (task 56). Five more kinds of document, each with a default template, a test and an example (task 57). "This note calls for" suggestions from typed plan items, and one button to fill them all (tasks 62, 63).
- A stand-in model so everything runs with no key. Providers for Anthropic and for any OpenAI-compatible server.
- `README.md`, `MANUAL_TEST.md`, `KNOWN_ISSUES.md`, `SECURITY.md`, `CONTRIBUTING.md`, `LICENSE`.

## Proven (and how)

| Claim | Proof | When |
|---|---|---|
| 176 tests pass on the in-process database | `npm test` | 2026-11-21 |
| The same 170 tests pass on a real PostgreSQL 17 server | `npm run test:postgres` against a scratch server; the first run of this found and fixed two bugs in that path | 2026-11-21 |
| A fresh clone starts with one command | `git clone`, `npm install`, `npm run demo`, sign-in over HTTP | 2026-11-20 |
| The app and the first-admin script run on real PostgreSQL | `npm run create-admin`, then sign-in as that admin | 2026-11-20 |
| `docker compose up` starts the app on PostgreSQL and a demo sign-in works | GitHub Actions run 44936573508 on commit `a9de9ab`, both jobs green | 2026-11-21 |
| Types, tests and the PostgreSQL tests pass on a clean hosted machine | same run, job `test` | 2026-11-21 |
| `MANUAL_TEST.md` walked at desktop width, layout checked at phone width | `docs/manual-test-runs/2026-11-21.md` | 2026-11-21 |

## Evidence for every ticked task

A task is ticked only when the thing in this column exists. Run the format check, the type check and all the tests with `npm run verify`; they also run on every push (latest green run: 44941876880 on commit `09a3dc7`).

| Task | Evidence |
|---|---|
| 1 | `tests/audio.test.ts`: "hands back each demo visit's made-up transcript", "refuses any other audio" |
| 2 | `tests/audio.test.ts`: "makes a visit whose transcript came from audio" |
| 3 | `tests/audio.test.ts`: same test asserts no recording row; "keeps the recording ... only when"; later `tests/audio2.test.ts` "recordings follow the organisation's rule" |
| 4 | `tests/audio.test.ts`: "is sent the recording with the key" (against a local fake server; no real transcriber run) |
| 5 | `tests/audio.test.ts`: "the page names the transcriber" |
| 6 | `docs/manual-test-runs/2026-11-21.md`, desktop table. Steps C6, F3, J not run |
| 7 | `docs/phone-visit.jpg`, `docs/phone-document.jpg`, same run file. Caveat: layout checked page by page; flows not all repeated at phone width |
| 8 | `docs/use-cases/clinic.md`, `hospital-department.md`, `builder.md` |
| 9 | `docs/use-cases/referral-coordinator.md` |
| 10 | `docs/for-startups.md`, `docs/for-enterprises.md`, linked from `README.md` |
| 11 | `docs/launch-post-draft.md` (not published) |
| 12 | `tests/editing.test.ts`: "changing your own password" |
| 13 | `tests/editing.test.ts`: "editing a patient", "editing a visit" |
| 14 | `tests/editing.test.ts`: "editing a typed fact in place" |
| 15 | CI run 44936573508, job `compose`: `docker compose up`, sign-in on demo data. Caveat: never run by hand |
| 16 | `.github/workflows/checks.yml`; same CI run, job `test` |
| 17 | `tests/output.test.ts`: "adds 30 patients and 90 visits"; `npm run seed:large` |
| 18 | `tests/output.test.ts`: print view tests (draft and signed) |
| 19 | `tests/output.test.ts`: "exports as a Word file that carries the signature" |
| 20 | `docs/blog/01-show-the-source.md` |
| 23 | `eval/visits.ts`; `tests/eval.test.ts`: "is 40 made-up visits", "every expected fact is really said" |
| 24 | `npm run eval` and `eval/score.ts`; `tests/eval.test.ts` scorer tests and "running the evaluation". No model has been measured: the stand-in refuses these visits |
| 25 | `tests/modelcalls.test.ts`: unreadable once, unreadable twice, declined, other |
| 26 | `tests/model.test.ts`: "a long visit" (two tests, about 20,000 made-up words) |
| 27 | `tests/modelcalls.test.ts`: "is logged without any content" |
| 28 | `tests/modelcalls.test.ts`: "the monthly ceiling". Note: a ceiling on calls, not on money |
| 29 | `tests/kinds.test.ts`: database and code agree on formats; `docs/examples/note-formats.md`; `tests/examples.test.ts` |
| 30 | `tests/formats.test.ts` (six tests) |
| 31 | `tests/review.test.ts`: "a clinician's drafting style" |
| 32 | `tests/review.test.ts`: "drafting one section again" |
| 33 | `tests/review.test.ts`: "what changed before signing" |
| 34 | `tests/provenance.test.ts`: "what the note left out" |
| 35 | `docs/blog/02-eval-without-patients.md` |
| 36 | `docs/clinician-review.md`. No review has happened |
| 38 | `tests/audio2.test.ts`: "a caption file makes a visit with times ... each drafted line then shows when it was said" |
| 40 | `tests/audio2.test.ts`: "who is speaking" (two tests). Scribe does not separate voices itself |
| 41 | `docs/manual-test-runs/2026-11-21.md`, recording table; `tests/audio2.test.ts` page test. Caveat: synthetic tone, not a microphone |
| 42 | same run file: pause, resume, discard rows. Same caveat |
| 44 | `tests/audio2.test.ts`: "dictation" (three tests) |
| 45 | `tests/audio2.test.ts`: "caption files" (.vtt and .srt) |
| 47 | `tests/audio2.test.ts`: "the word list is sent to the transcriber as a hint and applied" |
| 48 | `tests/editing.test.ts` "editing a visit" (transcript editable until a note exists); `tests/audio2.test.ts` asserts the audit row with who and when |
| 49 | `tests/audio2.test.ts`: "recordings follow the organisation's rule" including the purge |
| 50 | `tests/audio2.test.ts`: "one transcription at a time" |
| 52 | `docs/blog/03-local-audio.md` |
| 53 | `docs/examples/from-audio.md`; `tests/examples.test.ts` "from audio" |
| 54 | `tests/pdf.test.ts`: fill and read back; download is the filled PDF |
| 55 | `tests/pdf.test.ts`: "is uploaded by an admin, shows its fields for mapping"; HTTP upload test |
| 56 | `tests/documents2.test.ts`: "a Word letter as a plain PDF" (two tests) |
| 57 | `tests/documents2.test.ts`: kinds agree with the database; `docs/examples/more-documents.md`; `tests/examples.test.ts` |
| 62 | `tests/documents2.test.ts`: "fill-all makes each called-for document once" |
| 63 | `tests/documents2.test.ts`: "comes from its typed plan items", "a visit with a test ordered" |

Quality: Scribe has been checked against the 84 checks of the project's quality standard. It does not yet hold level 1 (15 of 19 pass, 2 do not apply, 1 partly: A5, 1 fails: A6). `quality/EVIDENCE.md` has every verdict with its evidence; `QUALITY-AUDIT.md` has the plan, worst first.

## Not proven

- `docker compose up` has been run only by the automatic checks, never by hand, and never with `DEMO_MODE=0`.
- No draft has been made with a live model key. No key is on file for this project.
- No real transcription server has been run; the provider is tested against a fake server.
- No clinician has reviewed any output.
- `MANUAL_TEST.md` steps C6 (open the file in Word), F3 and J (real model) have not been run. At phone width the layout was checked page by page; the flows were not all clicked through again.

## In progress

- Nothing half-done. December (tasks 1 to 20) is complete. January (tasks 21 to 36) is complete except 21 and 22.

## Next task

Quality before features. Work down the level 1 failures in `QUALITY-AUDIT.md` in the order given there. Done: A4, K3, B5, J4, A2, B3, K1, J1, J2, M4. One level 1 check still fails, and one is partly done:

**A6, one write path per table.** Today several files write the same table. The plan, in order:
1. `form_templates`: one `insertTemplate` in `server/paperwork.ts`, used by `addTemplate`, both seed files and `scripts/create-admin.ts`.
2. `orgs` and `users`: new `server/people.ts` owning every insert and update (create organisation, create person, remove person, drafting style, password, the demo lock, the four organisation settings). `server/auth.ts`, `server/routes/admin.ts`, `server/routes/account.ts`, the seeds and `create-admin` call it.
3. `patients` and `visits`: new `server/visits.ts` owning create and update (move `getVisit` and `editVisit` there from `server/notes.ts`; the routes and seeds call it).
4. `documents`: `signNote` in `server/notes.ts` marks old documents out of date. Move that one statement behind a function in `server/paperwork.ts`.
5. `recordings` and `audit_events`: the purge writes both directly. Give `server/recordings.ts` the insert as well, and have the purge call `audit`.
6. Write `scripts/check-one-write-path.mjs`: for each table, the files that contain an INSERT or UPDATE of it must be exactly the one owner listed in `quality/write-paths.json`. Add it to `verify` and CI.
No behaviour changes; the tests already cover every path.

**A5, the old path goes with the new.** Done by hand for each replacement so far. Make it standing: a line in `CONTRIBUTING.md` and a place in each commit message.

When level 1 holds, work the level 2 list in `quality/EVIDENCE.md`, largest first: C6 and D2 (a real-model run, blocked on a key), C4 (show three tests fail when the code is broken), D1 (written success criteria for the evaluation), L1 (`quality/CLAIMS.md` with a check), L6 (code of conduct, changelog, maintainer), H1 and H4 (secret scan and name guard in CI), I2 (licence list), L4 (settings check), M1 (accessibility run).

Skipped, with the reason. Come back when the reason is gone:

| Task | Why it waits |
|---|---|
| 21 | Needs a model key put on file for this project by the owner (in `.env`, never committed). No other project's key may be used |
| 22 | Needs a model server to point at |
| 36 (first review) | The protocol is written; needs a clinician |
| 37 | A local Whisper service: this laptop must stay light and has no Docker |
| 39 | Playing a recording from a note line is wired; hearing it needs a transcriber that returns times with a kept recording |
| 43 | Chunked, resumable upload: not started |
| 46 | Word error rate on recordings: needs a real transcriber and made-up recordings read aloud |
| 51 | Home-screen install: files are served and tested, but the offline worker did not register in the builders' browser |

Tick a task only when its proof is in the repository, then update this file, commit and push.

Plan files: `docs/STATE-OF-THE-ART.md` (sourced research and the gap list), `ROADMAP.md` (December 2026 to November 2027, targets), `TASKS.md` (200 tasks).

## Rules that hold everywhere

Private only until the owner says otherwise. Made-up data only. The clinician reviews and signs every note. No medical advice, no diagnosis, not a medical device. No claim of any compliance or certification. No em dashes. One job at a time on the build laptop.
