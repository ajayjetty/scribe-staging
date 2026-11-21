# Quality audit

Date: 2026-11-21. Written by the build session, reading its own code the way a CTO would before adopting it.

The owner's standard (`QUALITY.md` in the plan repository) did not exist yet when this was written. This audit uses three rules given ahead of it: a task is ticked only with evidence; no test that merely mirrors the code; no claim in the README without proof. When the full standard appears, this file is redone against it.

How to read it: findings are ordered worst first. "Fixed" means changed in this repository with a test that fails without the fix. "Open" means still true today.

## Fixed in this pass

| # | Finding | Why it mattered | Fix | Proof |
|---|---|---|---|---|
| 1 | **Demo sign-ins survived leaving demo mode.** A server first started with `DEMO_MODE=1` and later switched to `0` kept every demo account, all sharing a password printed in this repository. | Anyone who read the README could sign in to a server that had moved to real use. | On start with demo mode off, every account that still has the published password is locked and its sessions ended. | `tests/quality.test.ts`, "leaving demo mode" |
| 2 | **The server log could hold patient data.** An unexpected error was logged whole. A database error's details can quote an entire row, and a model error can quote what was sent to it. | Log files are copied, shipped and read by people who should never see a transcript. | Errors are logged as kind, error code, route pattern and code location only. Never the message or details. | `tests/quality.test.ts`, "the server log" (two tests) |
| 3 | **The signature fingerprint was stored and never checked.** Signing recorded a hash of the note; nothing ever compared it again. | It looked like tamper evidence and was not. | Every read of a signed note recomputes the fingerprint. A mismatch is shown on screen and blocks export, new documents, approval and download. | `tests/quality.test.ts`: the guard trigger is switched off as the database owner, a signed line is rewritten, and each of the five paths refuses |
| 4 | **Words in the address bar were shown as the app's own messages.** `?error=...` on any page printed that text in a red box. | A crafted link could put a convincing instruction on a real Scribe page. | Messages carried in an address need a seal made with the server's secret, bound to that exact message. | `tests/quality.test.ts`, "a message shown after a redirect" |
| 5 | **A shared counter between requests.** The number of tries for a model call lived in one module variable. | Two people drafting at once could log each other's count. Small, but exactly the kind of bug that erodes trust in a log. | The count lives with the call (async context). | `tests/quality.test.ts`, "two people drafting at the same moment" |
| 6 | **Three tests only restated a constant** (the list of approvals, the safety line, the number of formats). | They would pass for wrong behaviour and fail for a harmless rename. | Removed. What they guarded is tested where it is enforced. | `git log` for this commit |
| 7 | **"Calls nothing outside unless told to" was a claim with no check.** | A CTO would ask how we know. | A test scans the server code: only the model provider and the transcription provider may open a connection. | `tests/quality.test.ts`, last test |
| 8a | **The session secret was made up and kept in the database, even in real use**, and a misspelled provider name silently became the stand-in. | A secret in the database is one backup away from forged sessions; a silent fallback hides a misconfiguration. | With demo mode off the server refuses to start without a `SESSION_SECRET` of 32 characters or more, and refuses a provider that is misspelled or half set. | `tests/quality.test.ts`, "starting for real use" |
| 8b | **Every route lived in one 900-line function.** | Hard to read, hard to review a change to one area. | Split into `server/routes/` (account, visits, notes, paperwork, admin) with one shared context; `server/app.ts` keeps only what every request passes through. No behaviour change. | The same 153 tests pass before and after; CI on the commit |
| 8c | **No formatter, and nothing stopped unused code piling up.** | Inconsistent style and dead imports are the first thing a reviewer sees. | Prettier, checked in CI; unused names are now a compile error (`noUnusedLocals`). | `npm run verify` runs the format check, the type check and the tests |
| 8 | **A commit was pushed with a test file that did not compile** (`f82cf0f`), because the test output was filtered and the commit command did not depend on the tests passing. | The main branch was red for one commit. | `npm run verify` (types, then tests); commits now depend on it. CI caught it, which is what CI is for. | CI run 44941800177 (red), 44941876880 (green) |

## Open, worst first

| # | Finding | Severity | What it would take |
|---|---|---|---|
| 9 | **No real model, no real transcriber and no clinician has ever touched this.** Every claim about drafting quality rests on a stand-in and on scripted visits. | High | A key or model server for this project; a clinician; then publish the numbers, good or bad. |
| 10 | **The source check proves presence, not meaning.** A line is accepted if its quoted words are in the transcript, even if the line misreads them. A model could quote "no chest pain" and write "chest pain". | High (and stated in `KNOWN_ISSUES.md`) | An entailment check, or showing source words more prominently than the line. Today the clinician's reading is the only defence. |
| 12 | **Database rows are untyped** (`Record<string, any>`). A misspelled column is a runtime `undefined`, not a compile error. `server/views/pages.ts` is still long HTML template strings. | Medium | Row types per table, or generated types; split the pages file by area as the routes were. |
| 14 | **Whole files are held in memory.** A 50 MB recording is read into memory, stored as one database value when kept, and a Word template is unzipped in memory with no limit on its unpacked size. | Medium | Stream to disk or object storage; cap unpacked size. |
| 15 | **Only sign-in is rate limited**, and that limit is per process and resets on restart. | Medium | Limits in the database or at the proxy; a general per-user limit on model calls exists only as the monthly ceiling. |
| 16 | **The app's own database login is all-powerful.** The wall binds the role used for requests; migrations, seeding, sign-in lookup and the recording purge run above it. | Medium | Separate logins for migration and for run time. |
| 18 | **No second sign-in factor, no single sign-on, no password reset, passwords checked for length only.** | Medium | Roadmap month 10 (September 2027). |
| 19 | **The container runs TypeScript through a loader at run time** instead of a built artifact, and the image has not been scanned. | Low | A build step and a scan in CI. |
| 20 | **Sign-in has no form token.** Another site could sign a visitor in to an account the attacker controls. | Low | A pre-session token on the sign-in form. |
| 21 | **Styles are allowed inline** in the content security policy. Scripts are not. | Low | Move the few inline styles to the style sheet. |
| 22 | **Every page load runs up to three small transactions** (session, organisation name, model allowance). | Low | Fold into one. |
| 23 | **Migrations only go forward.** There is no tested way back. | Low | Document restore-from-backup as the way back; test an upgrade from every released version. |
| 24 | **Record numbers in addresses count across organisations.** | Low | Per-organisation numbering or opaque ids. |
| 25 | **Tasks ticked with a caveat.** 7 (phone: layout checked, not every flow), 41 and 42 (recorder tested with a synthetic tone), 15 (Docker only in CI). | Stated | Listed with their evidence in `STATUS.md`. |

## README claims and their proof

Every factual claim in `README.md`, checked on 2026-11-21. Three were reworded in this pass because the proof did not carry them.

| Claim | Proof |
|---|---|
| Every line shows the transcript words it came from; a line whose words are not there blocks signing | `tests/notes.test.ts` "drafting" and "signing"; the database refuses too |
| Clicking a line lights its words up in the transcript | By hand: `docs/manual-test-runs/2026-11-21.md` step B5. No automated browser test |
| A signed note cannot be changed; a correction is a new signed version | `tests/notes.test.ts`: eight direct writes refused, as the app's role and as the owner's login |
| A signed note changed behind the app's back is caught | `tests/quality.test.ts` |
| Paperwork is filled into Word templates and PDF forms with a source on every blank | `tests/paperwork.test.ts`, `tests/pdf.test.ts`, `docs/examples/` |
| Only an approved document can be downloaded | `tests/paperwork.test.ts`, `tests/http.test.ts` |
| Scribe sends nothing anywhere by itself | `tests/quality.test.ts`: only the model and transcription providers can open a connection |
| Codes are suggestions with the note's words; kept only if the code is in the list and the words are in the note | `tests/paperwork.test.ts` |
| One organisation cannot read or write another's rows; no off switch | `tests/wall.test.ts` (ten tests) |
| The audit trail cannot be changed by the role the app works as | `tests/http.test.ts`. **Reworded:** the README used to say rows are "never changed or removed"; the database owner's login can |
| Signing and approval are enforced again by the database | `tests/notes.test.ts`, `tests/paperwork.test.ts` (direct SQL refused) |
| The demo needs no model key | Every test runs with none; CI |
| `docker compose up` works | CI job `compose` on every push. Never run by hand |
| A fresh clone starts with `npm install` and `npm run demo` | Done once by hand on 2026-11-20; CI does `npm ci` and the tests, not `npm run demo` |
| The same tests pass on a real PostgreSQL | CI job `test`; `npm run test:postgres` |
| The page says which model and transcriber are in use and whether anything leaves | `tests/http.test.ts`, `tests/audio.test.ts` |
| A real model or transcriber works | **No proof.** The README now says so where the providers are described |
| "A fifteen minute walk through" | **Removed:** nobody timed it |
| "Small enough to review" | **Reworded** to name the two short files a reviewer should read first |

## What a reviewer can run

```bash
npm run verify
```

Format check, types, then 150-odd tests on an in-process database, no key and no network. The same tests run on a real PostgreSQL with `npm run test:postgres`, and both run on every push with `docker compose up`.
