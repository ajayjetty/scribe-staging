# Status

Updated after every finished task, so another person, account or AI can continue from this repository alone.

Last update: 2026-11-21. 52 of 200 tasks ticked.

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
| 145 tests pass on the in-process database | `npm test` | 2026-11-21 |
| The same 137 tests pass on a real PostgreSQL 17 server | `npm run test:postgres` against a scratch server; the first run of this found and fixed two bugs in that path | 2026-11-21 |
| A fresh clone starts with one command | `git clone`, `npm install`, `npm run demo`, sign-in over HTTP | 2026-11-20 |
| The app and the first-admin script run on real PostgreSQL | `npm run create-admin`, then sign-in as that admin | 2026-11-20 |
| `docker compose up` starts the app on PostgreSQL and a demo sign-in works | GitHub Actions run 44936573508 on commit `a9de9ab`, both jobs green | 2026-11-21 |
| Types, tests and the PostgreSQL tests pass on a clean hosted machine | same run, job `test` | 2026-11-21 |
| `MANUAL_TEST.md` walked at desktop width, layout checked at phone width | `docs/manual-test-runs/2026-11-21.md` | 2026-11-21 |

## Not proven

- `docker compose up` has been run only by the automatic checks, never by hand, and never with `DEMO_MODE=0`.
- No draft has been made with a live model key. No key is on file for this project.
- No real transcription server has been run; the provider is tested against a fake server.
- No clinician has reviewed any output.
- `MANUAL_TEST.md` steps C6 (open the file in Word), F3 and J (real model) have not been run. At phone width the layout was checked page by page; the flows were not all clicked through again.

## In progress

- Nothing half-done. December (tasks 1 to 20) is complete. January (tasks 21 to 36) is complete except 21 and 22.

## Next task

Task 58 of `TASKS.md` (blanks written as underscores in Word templates), then 59, 60, 61, 64 to 68.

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
