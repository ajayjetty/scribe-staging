# Quality audit

Date: 2026-11-21. Written by the build session, reading its own code the way a CTO would before adopting it.

The standard is `QUALITY.md` in the private plan repository (84 checks, three levels). The verdict and evidence for every check is in `quality/EVIDENCE.md`. This file is the summary: where Scribe stands, what fails worst first, and what has been fixed.

## Where Scribe stands

**Scribe holds level 1 (private build) and no higher.** Of the 19 level 1 checks: 17 pass and 2 do not apply (the model is given no tools and Scribe sends no messages). Level 2 is not held: the checks that fail or were not run are listed below and in `KNOWN_ISSUES.md`.

## Level 1 failures, worst first, and the plan for each

| Order | Check | What fails | The fix |
|---|---|---|---|
| | None. Every level 1 failure found by the audit is in the table of fixes below | | |

Next, level 2: the checks that fail or were not run are listed in `quality/EVIDENCE.md`. The largest are C6 and D2 (no real-model run), C4 (tests not shown to fail), D1 (no written success criteria), L1 (no claims file with a check), L6 (no code of conduct or changelog), H1 and H4 (secret scan and name guard not in CI).

## Fixed against the standard

| Check | What was wrong | Fix | Proof |
|---|---|---|---|
| **A4** no word matching decides meaning | The stand-in sorted transcript sentences into sections by cue words, read spoken headings in dictation, and suggested codes by matching terms. Code decided who the clinician was from the words of a speaker label. An evaluation "baseline" was built on those rules | The stand-in replays recorded answers only and refuses everything else. Which speaker is the clinician is a stored choice a person makes. The keyword baseline is deleted. `scripts/check-no-word-decisions.mjs` lists all 309 patterns and word tests in 27 files; each file is on a reviewed list saying why its patterns are format only, and a changed count fails the build | `npm run check:words` in `verify` and in CI; `tests/notes.test.ts` ("the stand-in drafts only what was recorded"), `tests/provenance.test.ts` ("who the clinician is is a stored choice"), `tests/eval.test.ts`; `git grep -c -E 'sortByRules|sortDictation' -- server scripts tests eval` prints nothing |
| **K3** nothing deletes a user's rows | Drafting again deleted the old draft; removing a note line or a typed fact deleted it; drafting a section again deleted its lines | Removal is a mark with who and when, and each removed line or fact can be put back from the draft. Drafting again keeps the same note and marks its earlier lines. The role the app works as has lost the right to delete on every table. The one delete left is the recording rule an organisation chooses, on a reviewed list | `tests/quality.test.ts`, "nothing deletes a user's rows (K3)" (three tests, including the database grants and a scan of the code); `quality/deletes.md` |
| **B5** nothing fails quietly | A model line naming an unknown section was filed in the first section with no notice. A called-for document with no template was skipped in silence. A Word file whose tracked changes could not be read was reported as having none. Characters a plain PDF could not draw became "?" with no word. The offline worker's failure and a failed playback were swallowed. Failing to draw the error page ended the response with no log line. 25 catches had no reviewed list | Each is now said to the person or written to the log in the safe form. `scripts/check-catches.mjs` lists all 25 catches in 15 files, refuses an empty one, and fails when a count changes without a review | `npm run check:catches` in `verify` and CI; `tests/quality.test.ts`, "nothing fails quietly (B5)" (four tests); `tests/documents2.test.ts`, "a document the note calls for that has no template"; `quality/catches.json` |
| **J4** limits warn, never cut | A value longer than a PDF field's limit was cut. The word list was cut at 800 characters when sent as a hint and at 500 entries when saved. A long reminder, speaker name or section name was cut. Full list pages did not say they were partial. There was no list of limits | Nothing is cut: the PDF value is written whole and the page names the field; too-long input is refused with the count; full lists say so. Every limit is in `quality/LIMITS.md` | `tests/pdf.test.ts` (the 26 character member id is written whole and reported), `tests/quality.test.ts` "an input that is too long is refused in plain words, never cut", `tests/model.test.ts` "a long visit" (drafted in parts, nothing lost), `tests/modelcalls.test.ts` "the monthly ceiling" |
| **A2** boundaries enforced by a check | Boundaries were habit | A test reads every file's imports: the copied engine files stand alone; the model providers know nothing of the database, the wall, the routes or the pages; the pages never reach the database; only the web layer imports the web framework; the product never imports its tests or scripts | `tests/structure.test.ts`, "module boundaries (A2)" (five tests), in CI. On its first run it failed on a real import and had to be made precise, which shows it can fail |
| **B3** every table typed by contract or reviewed | Fourteen tables were neither under contract nor on a reviewed list | `quality/tables.json` names every table outside the contracts with why its columns are typed as they are, and every JSON column with why it is structure and not a figure. A test fails on a new table or a new JSON column until it is reviewed, and checks that the clinical figures are numeric with a checked unit beside them | `tests/structure.test.ts`, "every stored value has a real type (B3)" |
| **K1** migrations proven on old data | No test migrated an older database up | A test builds a database with only the first migration, fills it by plain SQL as the first version would have (a signed note, an approved document, an audit row), runs every later migration, and reads it with today's code: the old signature still verifies, the old approval still allows export, and nothing is lost. One migration renames a column (`011`); the test passes through it | `tests/structure.test.ts`, "upgrading a database made by the first version (K1)", in CI on both databases. There is no release yet, so "the previous release" is the first schema |
| **J1** every change in the audit log with old value, new value, who, when, request | The trail said who did what to which record and when, not what the value was before and after, or which request | Every edit writes the fields it changed with the value before and after, and the id of the request, which is also sent back in the response header. Covers patients, visits, note lines and typed facts (edit, remove, put back), document blanks, signing, approval, code decisions, template maps, settings, the model limit, drafting style and people. A password change is recorded without the password. The audit page shows before and after | `tests/quality.test.ts`, "every change is in the audit trail ... (J1)" (two tests). Limit: drafting again records counts in the row's detail; the earlier lines themselves are kept as rows marked removed |
| **J2** every model call recorded with size, time and cost | Size and time were recorded; cost was not, and nothing printed the calls | Each call records the tokens the provider reported and its cost from the prices the operator sets (`MODEL_PRICE_IN_PER_MTOK`, `MODEL_PRICE_OUT_PER_MTOK`). When tokens or prices are missing the cost is stored as unknown, never as a guess. The stand-in calls no service and is recorded as costing nothing. `npm run calls` prints the latest calls | `tests/modelcalls.test.ts`, "what a model call cost (J2)" (four tests); `npm run calls -- 3` on a scratch demo database printed: `2026-11-21 14:23:39  Harbor Street Family Clinic (demo)  draft  stand-in (not a model)  sent 1136 characters, returned 2808  tokens not reported  0 ms  $0.000000  worked`. No real provider's token report has been seen yet |
| **M4** every screen has its phone side | Seven newer screens had never been looked at at phone width | All fifteen screens measured at 375 wide, none wider than the screen. Scribe is one responsive web app; there is no separate phone app to keep in step | `docs/manual-test-runs/2026-11-21.md`, last section, with the method and its limit |
| **A6** one way to do each thing | Templates were inserted from four files; users, visits, patients, organisations, documents, recordings and audit rows were each written from two or more. Nothing checked where the model was called | Each table is written from one file: routes, seeds and scripts call functions in it. The database itself marks a replaced note's documents out of date. Three build checks: one write path per table, one place that calls the model, and every app model call inside the function that records it | `npm run check:writes`, `npm run check:model`; both shown to fail on a deliberate break (`quality/EVIDENCE.md`, line A6) |
| **A5** old path gone with the new | Checked by hand, once | `quality/replaced.json` records the text of every replaced path and a build check fails if any comes back. The hand-on exports left behind when functions moved were removed | `npm run check:replaced` |

## Fixed before the standard arrived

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

## Other open findings from the first read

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
