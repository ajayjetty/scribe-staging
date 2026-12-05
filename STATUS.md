# Status

Updated after every finished task, so another person, account or AI can continue from this repository alone.

Last update: 2026-12-05.

**Published files (owner's rule, 2026-12-05):** `README.md`, `METRICS.md` (every measured result), `STATUS.md`, `CHANGELOG.md`; tests: `npm run verify`, 266 pass. Each is updated in the same commit as the change it describes.

## Resume here (2026-12-03)

**Done today, on `v2-work`:** the secret scan runs on the laptop (`npm run check:secrets`, no leaks in 81 commits); Docker is on the owner list (item 8: needs his admin password, no Homebrew here); the plan for roadmap item 17, Meeting to tasks, is written: `docs/plans/17-meeting-to-tasks.md`.

**Proven today:** the desk's paid real-model round 1 (`eval/results/opus-5-5-round1-2026-12-03.md`, made-up visits, $1.81): 40 of 40 visits drafted, 0 made up, 0.0% not found of 639, 0.0% missed of 235, all 8 must-not-happen cases held, dose change typed as one entry 5 of 5. Nothing to fix from it. No clinician has reviewed this output.

**Running:** nothing on the laptop. The desk may run more real-model rounds today; results come to the build session to fix.

**Open:** Docker on this Mac (owner); `scripts/ci-real-use.sh` waits for Docker; `.github/workflows/checks.yml` still runs on pushes to `v2-work` (changing it was blocked for this session); the owner questions in the item 17 plan (may staff accept phone and insurer changes; a paid real-model check of meeting drafting).

**Next:** item 17 is built (2026-12-04, see the `v2-work` table). Left on it: a paid real-model check of meeting drafting (owner's yes), and the owner's answer on whether staff may accept insurer and member id changes. Then the next roadmap row the desk gives.

**Exact commands to resume:**

```bash
cd ~/Desktop/Claude\ Projects/Scribe && git fetch && git checkout v2-work && git pull
npm ci
"$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh" scribe-verify nice -n 10 npm run verify
"$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh" scribe-secrets nice -n 10 npm run check:secrets
python3 ~/Desktop/Claude\ Projects/OpenJetty-plan/tools/actions-meter.py
```

Real Postgres tests (when a migration changes), with Postgres.app: start a scratch server on port 55481, then `TEST_DATABASE_URL=postgres://scribe@127.0.0.1:55481/scribe nice -n 19 npm run test:postgres`. Branch `main` (fdab8c7) is the V1 hand-test build; `HAND-TEST.md` is the owner's 15-minute test.

## Progress by version

Scribe moves one version at a time (`VERSIONS.md`). No task of a later version is started until the current version's gate passes.

| Version | Tasks | Counted as done | Exit gate |
|---|---|---|---|
| **V1** (current): works from one command, honest, safe, ready to be made public | 1 to 20 | **20 of 20** | **Not passed.** Needs level 2 of the quality standard. Level 1 is held; 38 of level 2's 47 checks pass, 5 do not apply, 4 are open, all waiting for the owner |
| V2: real model, real audio, paperwork on realistic inputs | 21 to 68 | 0 of 48 | Not started. 32 tasks were done early; they wait to be re-verified and do not count |
| V3: depth and connections | 69 to 151 | 0 of 83 | Not started |
| V4: enterprise ready, 1.0 | 152 to 200 | 0 of 49 | Not started |

**What V1's gate waits for:** only the "Owner list for V1" below. The build session has nothing left in V1 it can do alone.

**Out-of-order work is stopped.** The build session works only on V1's gate items until V1 is tagged.

## Owner list for V1

Everything else in V1 is done. Only these remain, and only the owner or a clinician can do them. Nothing here has been approved or done on his behalf.

| # | What | Who | What it closes |
|---|---|---|---|
| 1 | Done 2026-11-27, see "Broad real-model run: result". Left for the desk: the two short runs listed there. The broad run was the test (command below). It covers every AI flow: 8 must-not cases, 40 drafts with the typed dose fields, 40 plain-language rewrites, 40 code suggestions | Desk, on the owner's $350 budget | C6, D2, J3 |
| 2 | Add the repository secret `NAME_GUARD_WORDS`: one real name or phrase per line that must never appear | Owner | H4, C5 |
| 3 | Read `README.md`, `KNOWN_ISSUES.md` and `QUALITY-AUDIT.md` | Owner | N3 |
| 5 | Confirm or move the bars in `eval/README.md` (0 made up, at most 2% not found, at most 10% missed) | Owner | D1 caveat |
| 6 | Hand test: `HAND-TEST.md`, five cases, about 15 minutes, each step with its exact expected result | Owner | Manual test |
| 8 | Install Docker on this Mac (Docker Desktop, or Homebrew then Colima), which needs your admin password, so `docker compose up` and `scripts/ci-real-use.sh` can run here again. Say which; the build session then runs both and records the result | Owner | Docker checks on the laptop |
| 7 | Say yes to the `v1` tag once 1 to 6 are done. Publishing stays a separate decision | Owner | V1 gate, part 4 |

Not needed for V1's gate, wanted at V2: a clinician's first review (`docs/clinician-review.md`).

**Real-model run, 2026-11-22:** run by the control session on the owner's order. Claude Opus 5.5, 48 requests, 117,122 tokens in, 33,943 out, **$1.1473** of $2.00. 40 of 40 visits; 0.5% not found, 0.0% missed, all 8 must-not cases held. **The 5 "made-up doses" were a grader error:** each was the current dose, in the transcript and in its own quote. Grader fixed with regression tests; re-scored from saved answers with no paid call: **0 made up, all bars met.** **Typed dose change built 2026-11-23, no paid call:** a dose change is one medicine with a current dose and a new dose, each tied to its own transcript words (migration 019). The warning path is gone. Two separate entries at different doses now block signing, and on notes signed earlier they block the document's medicine list until a person types it. Old signatures verify unchanged. The new fields have not been run on a real model. Maintainer confirmed: Ajay, hello@openjetty.ai.

**Decision taken without asking, as ordered:** the 9 model-dependent checks stay in V1's gate, because `QUALITY.md` marks them level 2 and V1 needs level 2. V1 is therefore not tagged, and is not described as holding level 2, until item 1 is done. No paid model call has been made.

## Broad real-model run: result (2026-11-27)

Run by the desk. Claude Opus 5.5, 125 requests, **$1.7133** of the $10 stop, 209,859 tokens in and 43,692 out. Full report: `eval/results/opus-5-5-broad-2026-11-27.md`, with the answers saved beside it.

- Drafting, 39 of 40 visits (1 lost to a connection error): 0 made up, 0.0% of facts missed, 0.8% of items not found. Bars met, except "every visit is drafted".
- All 8 must-not cases held. Rewriting: 146 sentences, all backed by the note. Codes: 34 picks, none dropped, the knee codes on the right side every time. All 5 dose changes typed as one medicine with a current and a new dose.
- **The 0.8% not found were all one thing:** each dose-change plan line said "from 10 mg to 20 mg" while quoting only the sentence with the new dose. The check was right to flag it, but every real dose change would stop for a clinician. **Fixed in the prompt** (a plan line names only the new dose), with a test; not yet run on a real model.

**Two short runs for the desk** (about $0.20 together). First, finish the broad run: this retries the one failed visit and its rewrite and codes, and pays for nothing done.

```bash
MODEL_PROVIDER=anthropic MODEL_NAME=claude-opus-5-5 MODEL_API_KEY="$(sed -n 's/^ANTHROPIC_API_KEY=//p' ~/OpenJetty-local/local.env | tr -d '"')" npm run eval:capped -- 10 4 20 opus-5-5-broad-2026-11-27
```

Then check the prompt fix on the 5 dose-change visits only:

```bash
MODEL_PROVIDER=anthropic MODEL_NAME=claude-opus-5-5 MODEL_API_KEY="$(sed -n 's/^ANTHROPIC_API_KEY=//p' ~/OpenJetty-local/local.env | tr -d '"')" npm run eval:capped -- 2 4 20 opus-5-5-dose-retest-2026-11-27 0 blood_pressure_follow_up
```

Expected for the second run: "Not found: 0.0%" and "Dose change typed as one entry with current and new dose: 5 of 5 visits". Commit the `.json` and `.md` files each run writes.

## The broad real-model test, for the desk (2026-11-27)

One command, run from the repository folder. It reads the key into that command only, and never prints or stores it:

```bash
MODEL_PROVIDER=anthropic MODEL_NAME=claude-opus-5-5 MODEL_API_KEY="$(sed -n 's/^ANTHROPIC_API_KEY=//p' ~/OpenJetty-local/local.env | tr -d '"')" npm run eval:capped -- 10 4 20 opus-5-5-broad-2026-11-27
```

- **What it runs:** the 8 "must not happen" cases, all 40 made-up visits drafted as SOAP (now with the typed current and new dose), then for each visit the plain-language rewrite and the code suggestions, sent exactly the lines the app sends. That is 128 requests to Claude Opus 5.5.
- **Cost:** about $2.50, estimated from the last real run's $0.027 per draft. The hard stop is $10: a request is sent only if the most it could cost still fits.
- **If it stops part way:** run the same line again. It continues from `eval/results/opus-5-5-broad-2026-11-27.json` and never pays twice.
- **What comes out:** `eval/results/opus-5-5-broad-2026-11-27.md`. It gives drafting bars, must-not cases, rewrite sentences not backed by the note, codes dropped by the app's rules, how many of the 5 dose changes were typed as one entry, tokens, cost and time. Commit both files.
- **Proof the script works:** on 2026-11-27 it ran all 128 requests against a fake local server, with no key and no cost, and wrote its report.

## Release review, 2026-11-24

Seven read-only reviewers looked at Scribe one after another (clinical safety, the wall and access, integrity of what is signed, honest failures, outside inputs, truth of the documents, tests that bite), then one skeptic tried to refute every finding. 5 were confirmed and none refuted. All 5 are fixed, each with a test:

| Finding | Severity | Fix | Proof |
|---|---|---|---|
| A spoken "twenty five" also counted as 20 and as 5, so a line saying 20 mg or 5 mg passed the source check | high, clinical | A tens word followed by a units word counts as the combined number only | `tests/eval.test.ts` "catches a changed number"; fails on the old code |
| The sign-in form accepted a post from another site, which could sign a browser into someone else's account | medium | Sign-in refuses a form that a browser says came from another site | `tests/http.test.ts` "refuses a sign-in form posted from another site" |
| The database password in the compose file was not in `.env.example`, and a changed password does nothing for a volume already made | medium | Listed in `.env.example`; README and SECURITY say to remove the demo volume first; the settings check now covers settings the compose file reads | `npm run check:settings` fails without the line |
| A model call where one request reported tokens and another did not was logged with a partial cost as if known | low | Any request without token counts makes the call's tokens and cost unknown | `tests/modelcalls.test.ts` |

Quickstart checked again after the fixes, from a clean clone at `8fd0116`: `npm ci`, `npm run demo`, a sign-in, a cross-site sign-in refused with 403, and all 221 tests passed. One finding row above covers two review findings about the database password.

## Documentation, 2026-11-23

The README now covers what Scribe is, who it is for, a real screenshot, a quickstart, configuration, architecture, use cases, clinical safety limits, known issues, tests, roadmap and contributing. Issue forms and a pull request template are in `.github/`. Quickstart proof: from a clean clone at `933de73` on Node 22.20, `npm ci`, `npm run demo`, a sign-in and all 220 tests passed. Nothing was published and no paid call was made.

## Rule: half the laptop (owner, permanent, 2026-12-04)

All lanes together use at most half the laptop's CPU, memory (8 GB) and power. Every build, test or script runs through the shared slot, one heavy job on the whole Mac at a time, for example:

```bash
"$HOME/Desktop/Claude Projects/OpenJetty-work/heavy-slots/run-heavy.sh" scribe-verify nice -n 10 npm run verify
```

Test runners use 1 worker (`vitest.config.ts`: `maxForks: 1`). No parallel sub-agents.

## Rule: GitHub Actions minutes (owner, 2026-12-03, replaces the 2026-11-30 rule)

Actions is back on and runs on every push to `main` and on pull requests. One limit across all the owner's projects: 2,000 minutes a month (November used 2,228; Scribe 397).

- Run `npm run verify` (and `npm run test:postgres` when the database changes) on the laptop first: one heavy job at a time, 3 cores, nice 19, 4 GB.
- Push to `main` or a pull request only when a step is finished, not each small commit. **Note:** the workflow also runs on pushes to `v2-work` (added 2026-11-29). Changing that trigger was blocked by this session's permission check on 2026-12-03, so until the owner or desk changes it, `v2-work` is pushed only when a step is finished, like `main`.
- Before such a push, run `python3 ~/Desktop/Claude\ Projects/OpenJetty-plan/tools/actions-meter.py`. At 1,800 minutes or more, stop pushing to `main` and pull requests and tell the desk. On 2026-12-03 it read 4 of 2,000.
- Pass this rule to any session you start.

Between 2026-11-30 and 2026-12-03 no hosted checks ran. Work in that window was checked on the laptop only; the entries say so.

## Laptop checks that used to run only on hosted machines (2026-12-03)

| Check | Status on the laptop | Command and result |
|---|---|---|
| Secret scan over the whole history | **Running.** gitleaks 8.30.1 from its official release, checked against its published SHA-256, kept in `~/.cache/scribe-tools` | `npm run check:secrets`: 81 commits and the working folder scanned, "no leaks found", exit 0 |
| `docker compose up` | **Not possible yet.** This Mac has no Docker and no Homebrew. Installing Docker Desktop (or Colima) needs an installer and the owner's admin password | Owner list |
| `scripts/ci-real-use.sh` (real-use start, https proxy, backup, restore) | **Not possible yet.** Needs Docker | Owner list |

## Branch `v2-work` (started 2026-11-29)

`main` is the hand-test build and stays as it is. New roadmap work is on `v2-work`, pushed after each item, so it cannot disturb the hand test. This follows the desk's instruction to go on with the next roadmap items before V1 is tagged; it changes the earlier rule that V2 waits. Every tick here is marked "early" and counts only when V2 becomes current. Merge to `main` after the hand test, with the owner's yes.

| Task | What | Proof |
|---|---|---|
| Roadmap 17 | Meeting to tasks: a huddle, call or meeting notes drafted into tasks, follow-ups and patient record updates (phone, insurer, member id), each with its words; accepted or dropped one by one; a record update changes the record only on accept, audited. Pages `/meetings`, `/tasks`. Migration 025. Plan: `docs/plans/17-meeting-to-tasks.md`. Real model: not run (paid; needs the owner's yes) | `tests/meetings.test.ts`, `tests/meetings.http.test.ts`; verify 266 and test:postgres 266 on the laptop, 2026-12-04 |
| 58 | Blanks drawn as underscores in an uploaded Word file, named after the words before them; the admin can call each what they like. Migration 023 | `tests/underscores.test.ts` |
| 59 | Optional blocks in a template, kept only when the note has a plan item of that typed kind; a block taken out takes its blanks with it. Found on the way: taking a block out could remove an identical paragraph elsewhere; fixed | `tests/clauses.test.ts` |
| 60 | Medication and problem lists as real Word table rows, each cell with its own source words | `tests/rows.test.ts` |
| 61 | A letterhead is never written into unless a blank is marked in it. Found on the way: a blank marked only in a header was neither listed nor filled, so a letter could leave with it standing. Both fixed | `tests/versions.test.ts` "an organisation's letterhead" |
| 64 | A document filled again keeps the earlier one, marked replaced. An approved one stays in force until the new one is approved. Migration 020 | `tests/versions.test.ts` "a document filled again" |
| 65 | A second, different clinician for chosen document kinds. The rule in force at the first yes is kept on the document, and the database refuses the same person. Migration 022 | `tests/second.test.ts` |
| 66 | Recipient directory (specialists, payers, facilities) as typed records; a picked recipient fills the letter, which keeps its words if the entry is removed. Migration 021 | `tests/recipients.test.ts` |
| 43 | A long recording is sent in parts and goes on after a dropped connection; its SHA-256 is checked before use; its audio is emptied when the visit is saved or after a day. Migration 024. In a browser on 2026-11-29, a 2.5 MB recording whose second part was cut went on from where it was | `tests/uploads.test.ts` |
| 46 | Word error rate on made-up recordings; on a Mac it makes them with the system's synthetic voices. The table prints; no real transcriber has been run, so no rate is known | `tests/wer.test.ts`; `npm run eval:audio -- --make 2` on 2026-11-29 |
| 67 | Template library page, every example built and uploaded by a test | `docs/templates/README.md`, `tests/templatelibrary.test.ts` |
| 68 | Blog draft 4, not published | `docs/blog/04-your-own-forms.md` |

**V2 tasks left, each waiting for someone or something:** 21 and 22 (a key on file here, a local model server), 37 (a download: whisper.cpp or faster-whisper), 39 (a real transcriber that returns times, with a kept recording, and a listen), 51 (the offline worker in a real phone browser). The broad model run is done; the two short runs under "Broad real-model run: result" are still to be run.

**Proposed next items, for the desk to choose (none started):**

1. Retry once on a dropped connection, counted in the call log: 1 of 125 real requests failed that way and lost a draft. Small, no paid run needed.
2. Tasks 155 and 154: password reset by a one-time link, then a second sign-in factor. The two sign-in gaps listed first in `KNOWN_ISSUES.md`.
3. Task 160: retention and removing a patient's data on request, with a signed record. Needs the owner's decision first, because the rule is that rows are never wiped.
4. Task 131: search across patients, visits and documents inside the wall.
5. Task 159: audit trail filter and export.
6. Tasks 119 and 128: a work queue per role, and a manager's daily counts.

My order would be 1, 2, 4, 5, 6, and 3 when the owner has decided.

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
| 221 tests pass on the in-process database | `npm test` | 2026-11-22 |
| The same 221 tests pass on a real PostgreSQL server | `npm run test:postgres` against a scratch server | 2026-11-22 |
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

Quality: Scribe has been checked against the 84 checks of the project's quality standard. It holds level 1, private build (17 of 19 pass, 2 do not apply) and no higher. Of the 47 checks level 2 adds, 38 pass, 5 do not apply and 4 are open: C6 (a real transcription server), H4 and C5 (the name-guard list), N3 (the owner's read). `quality/EVIDENCE.md` has each verdict.

## Not proven

- `docker compose up` has been run only by the automatic checks, never by hand. Real-use mode, a first admin, an https proxy, backup and restore pass there: https://github.com/ajayjetty/scribe-staging/actions/runs/45048780838.
- Only drafting has run on a real model, once, on scripted made-up visits. Plain-language rewriting and code suggestions have not.
- No real transcription server has been run; the provider is tested against a fake server.
- No clinician has reviewed any output.
- `MANUAL_TEST.md` steps C6 (open the file in Word), F3 and J (real model) have not been run. At phone width (375) the main flow was clicked through on 2026-11-22: sign in, draft, sign, fill, approve, download.

## In progress

- Nothing half-done. Roadmap item 17 (Meeting to tasks) is built on `v2-work`, 2026-12-04. V1's tasks (1 to 20) are complete; V1's gate is not passed. Tasks done ahead of their version (32, all in V2) are marked "early" in `TASKS.md`, do not count, and their code stays.

## Next task

**Nothing the build session can do alone remains in V1.** No V2 task starts until V1 is tagged. See "Owner list for V1".

Level 1 holds: A4, K3, B5, J4, A2, B3, K1, J1, J2, M4, A6 and A5 were fixed in that order, each with its proof in `quality/EVIDENCE.md`.

How the code is laid out since A6, for whoever continues: each table is written from one file, named in `quality/write-paths.json` (`server/people.ts` for organisations and sign-ins, `server/visits.ts` for patients and visits, `server/notes.ts` for notes and their facts, `server/paperwork.ts` for templates and documents, `server/recordings.ts`, `server/formats.ts`, `server/codes.ts`, `server/audit.ts`, `server/modelCalls.ts`). Routes, seeds and scripts call functions there. A new table needs an owner on that list or `npm run verify` fails. When a change replaces a path, add the old text to `quality/replaced.json` in the same change.

Level 2 closed so far: C3, C4, D1, L1, L4, L5, L6, I2, H1, A1, A3, B2, B4, B6, E5, J5, K2, M1, N2.

Waiting on the owner (nothing here blocks the build session):

- **Name guard list.** Add a repository secret `NAME_GUARD_WORDS` on the private repository: one name or phrase per line that must never appear (real customers, people, addresses). Until then the CI step prints NOT RUN and check H4 is not passed.
- **Maintainer line.** `CONTRIBUTING.md` names the maintainer from the commit author. Confirm it, and how conduct reports should reach you, before publishing.
- **The bars in `eval/README.md`.** They were set by the build session before any model was measured (0 made up, at most 2% not found, at most 10% missed). Move them if you disagree.

Tasks that wait for the owner, a clinician or a key. All belong to V2 and are gate items of V2 in `VERSIONS.md`, not skipped:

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
