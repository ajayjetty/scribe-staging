# Evidence against the quality standard

Standard: `QUALITY.md` in the private plan repository, dated 2026-11-21. One line per check: the id, the level that needs it, the verdict, and the command with its output or the CI run. Checked on 2026-11-21 at commit `dddee5e` unless a line says otherwise.

A verdict is PASS only with evidence on the line. Everything else is written as it is: FAIL, PARTLY, NOT RUN, NOT DONE, NOT APPLICABLE (with the reason).

| Check | Level | Verdict | Evidence |
|---|---|---|---|
| A1 | 2 | FAIL | No `ARCHITECTURE.md`. `DESIGN.md` and the README path table cover part of it; no check that the paths exist |
| A2 | 1 | PASS | 2026-11-21. `npx vitest run tests/structure.test.ts` passes "module boundaries (A2)" (five tests); runs in CI. The test reads each file's run-time imports and fails on any that cross a boundary |
| A3 | 2 | NOT RUN | `npx knip` not run. Unused locals are a compile error (`noUnusedLocals`), unused exports are not checked |
| A4 | 1 | PASS | 2026-11-21, fixed in the commit that follows `b8cb819`. `node scripts/check-no-word-decisions.mjs` prints `check-no-word-decisions: 27 files with patterns, 309 patterns, all on the reviewed list as format only`, exit 0; runs in `npm run verify` and CI. The stand-in's word rules are gone: `git grep -c -E 'sortByRules\|sortDictation' -- server scripts tests eval` prints nothing. Limit of this check: the list is reviewed per file with an exact count, not per pattern, and browser scripts kept as text are not parsed |
| A5 | 1 | PASS | 2026-11-21. `node scripts/check-replaced.mjs` prints `check-replaced: 6 replaced paths, none found in 82 files`; in `npm run verify` and CI. `quality/replaced.json` records the exact text of each replaced path; the check fails if any is back in the code or tests. It is a plain search for recorded text, so it catches only a replacement someone wrote down: `CONTRIBUTING.md` makes that part of every such change. In this change the hand-on exports left in `server/notes.ts` after functions moved were removed: `git grep -c -E 'export \{.*\} from' -- server` prints nothing |
| A6 | 1 | PASS | 2026-11-21. Three rules, a build check each, all in `npm run verify` and CI. **One write path per table:** `node scripts/check-one-write-path.mjs` prints `check-one-write-path: 54 writes in 12 files, 20 tables, each written from one file`; owners are in `quality/write-paths.json`; a table in the migrations with no owner fails it. Shown to fail: a file `server/zz_break.ts` holding `UPDATE visits SET reason = $1` gave `server/zz_break.ts:1: writes visits. Only server/visits.ts may` and exit 1. **One place calls the model:** `node scripts/check-one-model-path.mjs` prints `2 files reach a service, 5 model calls in the app, each inside logged; 2 command-line scripts excused by name` (`quality/model-paths.json`). Shown to fail: taking `logged` off the two plain-language calls gave two lines `the app calls the model outside logged` and exit 1. Speech-to-text is the second service; it has one call site and is not recorded in `model_calls`. **One send path per channel:** does not apply, Scribe sends no messages. Tests are not scanned by the write check: they set up broken states on purpose |
| A7 | 2 | PASS (part) | `grep -rn 'process.env' server | cut -d: -f1 | sort | uniq -c` prints `2 server/env.ts`: one settings file. Logs go to standard output. State on disk: only the in-process demo database (`./data`), not used with `DATABASE_URL`. The "starts with only that list set" half is covered by CI job `compose` |
| A8 | 3 | PASS | `git ls-files '*.ts' | xargs wc -l | sort -rn | head -6`: 929 `server/engine/docx.ts`, 671 `server/paperwork.ts`, 518 `server/notes.ts`, 493 `server/views/pages.ts`, 473 `server/demo/visits.ts`. None over 1,500 |
| B1 | 1 | PASS | `npx tsc --noEmit` exit 0; `grep -c '"strict": true' tsconfig.json` prints 1. Also in CI: CI run 44941876880 and later runs on main (github.com/ajayjetty/scribe-staging/actions, private) |
| B2 | 2 | RECORDED | `git ls-files '*.ts' | xargs grep -E -o '(^|[^A-Za-z_])any([^A-Za-z_]|$)|@ts-ignore|@ts-expect-error|as unknown as' | wc -l` prints 39 (the standard's own command uses a word-boundary form this machine's grep does not support). First record; database rows are `Record<string, any>` |
| B3 | 1 | PASS | 2026-11-21. `tests/structure.test.ts` "every stored value has a real type (B3)": the six clinical tables are typed by contract (`tests/kinds.test.ts`), the other fourteen are on the reviewed list `quality/tables.json` with reasons, the five JSON columns are each reviewed as structure, and the clinical figures are numeric with a checked unit. A new table or JSON column fails the test until reviewed |
| B4 | 2 | PARTLY | Forms for patients, visits and typed facts go through `parseKind`; a model's answer through a schema (`tests/model.test.ts`). Other routes validate by hand. No per-route malformed-input test |
| B5 | 1 | PASS | 2026-11-21. `git ls-files server scripts eval \| xargs grep -n -E 'catch *\(?[a-z_]*\)? *\{ *\}'` prints nothing. `node scripts/check-catches.mjs` prints `check-catches: 25 catches in 15 files, none empty, all on the reviewed list`, exit 0; in `npm run verify` and CI. The reviewed list is `quality/catches.json`: each entry says whether the failure is rethrown in plain words, returned as a typed result, or reported. Quiet behaviours found and fixed are in `QUALITY-AUDIT.md`; tests: `tests/quality.test.ts` "nothing fails quietly (B5)". One retry exists (an unreadable model answer is tried once more); it is counted in the call log and is on the reviewed list |
| B6 | 2 | PARTLY | `tests/modelcalls.test.ts` and `tests/quality.test.ts` check the text shown for model failures and that internals do not appear. Not every known failure has such a test |
| C1 | 2 | PASS | CI job `test` does `npm ci` then `npm test` on a clean hosted machine with no keys: CI run 44941876880 and later runs on main (github.com/ajayjetty/scribe-staging/actions, private) |
| C2 | 1 | PASS | CI run 44941876880 and later runs on main (github.com/ajayjetty/scribe-staging/actions, private). One red commit on main (`f82cf0f`), fixed by the next |
| C3 | 2 | PARTLY | Outcome tests exist for each main flow (stored note lines, the filled document's text, the downloaded file). `quality/CLAIMS.md` does not exist; the mapping is in `QUALITY-AUDIT.md` |
| C4 | 2 | PASS at level 2 | 2026-11-21 at `5119745`. `sh scripts/deliberate-breaks.sh` breaks one line at a time and runs the suite: the wall opening a fixed organisation turned 15 tests red, `locate` finding words that are not there turned 11 red, a signed note always called intact turned 1 red. Tests named in `quality/BREAKS.md`. No mutation testing (level 3): NOT RUN |
| C5 | 2 | PARTLY | All seed and test data is invented and marked "(demo)". No name-guard check in CI |
| C6 | 2 | FAIL | The stand-in is the only proof of every AI flow. No real-model run exists |
| C7 | 2 | PASS | `tests/wall.test.ts` (ten tests) and the cross-organisation cases in `tests/http.test.ts`, in CI |
| D1 | 2 | PASS | 2026-11-21. `eval/README.md` (the folder is `eval`, not `evals`) lists the four model tasks with their criteria. Drafting has four measurable bars, held in `eval/criteria.ts`; `npm run eval` judges a run against them, writes the verdicts to the result file and exits 1 on a miss. `npx vitest run tests/eval.test.ts` passes 11 tests, four of them on the bars, including that the README and the code state the same numbers. The bars were written before any model was measured and are the project's own choice. Tasks 2 to 4 have criteria written and say plainly that they are not measured: that gap is D2 |
| D2 | 2 | PARTLY | `npm run eval` grades stored-shape outcomes (facts present, lines traced), not wording, on 40 made-up visits. Only the stand-in has been run; cost not recorded |
| D3 | 2 | NOT APPLICABLE YET | No user has reported a bug. No regression set |
| D4 | 2 | PARTLY | The scorer counts made-up vitals and medicines and untraced lines. No named negative cases for an action not asked for or a wrong "absent" claim |
| D5 | 3 | NOT DONE | One result file, no history |
| D6 | 3 | NOT DONE | No model-graded checks; no human spot-read |
| D7 | 2 | NOT APPLICABLE | The model is given no tools. It returns one typed answer checked by a schema |
| E1 | 2 | PASS (stand-in only) | Every note line stores its transcript place and words; every document blank its source (`tests/notes.test.ts`, `tests/paperwork.test.ts`). Not shown with a real model |
| E2 | 2 | PARTLY | `parseKind` stores a missing value as empty (`tests/kinds.test.ts`); a blank with no value stays visibly blank and blocks approval. No eval case with a real model |
| E3 | 2 | PARTLY | A failed model call is reported as failed, never as an empty draft (`tests/modelcalls.test.ts`). No eval case that the model says it does not know |
| E4 | 2 | PARTLY | Untraced lines block signing in the app and in the database. The check proves the quoted words are present, not that the line reads them correctly (see `KNOWN_ISSUES.md`) |
| E5 | 2 | PARTLY | Model output is parsed by a schema, stored through parameters, and shown through HTML escaping. No hostile-output test per sink |
| F1 | 2 | PARTLY | The transcript is placed inside `<transcript>` tags in the user turn, never in the system prompt (`server/model/llm.ts`). No eval case with an instruction hidden in a transcript |
| F2 | 2 | NOT APPLICABLE | No tools |
| F3 | 1 | NOT APPLICABLE | No tools are offered to the model, so none can run. Its answer cannot trigger any action: it is only stored as a draft |
| F4 | 1 | PASS | Nothing is sent by Scribe. The only ways out are downloads, and each needs a clinician's yes tied to that exact content: `tests/paperwork.test.ts` ("only a clinician approves ... an unapproved document cannot be exported"; an approved fingerprint that no longer matches refuses), `tests/output.test.ts` (a draft note cannot be exported), `tests/quality.test.ts` (no outside connection except the two providers) |
| F5 | 1 | NOT APPLICABLE | Scribe sends no messages. A download can be repeated; each one is an audit row |
| F6 | 2 | NOT APPLICABLE | No model-written queries |
| F7 | 2 | NOT DONE | No eval case that asks for the system prompt. No secret is ever placed in a prompt |
| F8 | 3 | NOT APPLICABLE | No outside connectors |
| G1 | 2 | PASS | Row rules forced on every organisation table, no off switch: `tests/wall.test.ts` in CI |
| G2 | 2 | PASS | `tests/wall.test.ts`: "sees nothing at all when no organisation was set" |
| G3 | 3 | PARTLY | Recordings and model calls are walled and tested. The recording purge runs above the wall by design. No search index or cache exists |
| G4 | 3 | NOT APPLICABLE | There is no staff access across organisations |
| H1 | 2 | NOT RUN | `gitleaks` not run. A manual `git grep` for key shapes found none |
| H2 | 1 | PASS | `git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v example` prints nothing |
| H3 | 3 | NOT APPLICABLE | No user tokens are stored |
| H4 | 2 | NOT RUN, the check exists | 2026-11-21. `scripts/check-names.mjs` searches every tracked file and every commit message for a word list kept outside the repository (`NAME_GUARD_WORDS`), and is a step in CI. Tried by hand: with a made-up list of two words it printed `2 words searched for in 159 text files and 41 commit messages, none found`; with a phrase known to be in the repository it listed three places and exited 1. **It has never been run with the owner's real list:** the repository has no `NAME_GUARD_WORDS` secret yet, and with no list the step prints NOT RUN. Waiting on the owner |
| H5 | 3 | PASS | `tests/quality.test.ts`, "the server log": a failing request writes one line with no message or detail |
| H6 | 3 | FAIL | No export or erase of a patient's data |
| I1 | 2 | PASS | `npm audit --omit=dev --audit-level high` prints `found 0 vulnerabilities` |
| I2 | 2 | PASS | 2026-11-21. `node scripts/third-party.mjs` prints `135 packages installed for running Scribe, every licence on the reviewed list, notices file current`; in `npm run verify` and CI. It reads the licence each package declares from `package-lock.json`, fails on one that is not on its reviewed list, and fails if `THIRD_PARTY_NOTICES.md` is stale. Counts: MIT 120, Apache-2.0 5, MIT AND Zlib 2, BSD-3-Clause 2, ISC 2, Unlicense 2, 0BSD 1, and one offered as MIT OR GPL-3.0 (pizzip, used under MIT). Two packages declare MIT in an older form and were read by hand. `npx license-checker --production --summary` on the installed packages agrees: no GPL-only and no unknown licence. Declared licences only: nobody has read every licence text |
| I3 | 1 | PASS | `git ls-files | grep -c -E 'pnpm-lock.yaml|package-lock.json|yarn.lock'` prints 1; CI and the Dockerfile install with `npm ci` |
| I4 | 3 | NOT DONE | No SBOM |
| I5 | 3 | NOT DONE | No releases, nothing signed |
| I6 | 3 | NOT RUN | Scorecard not run (private repo) |
| I7 | 3 | NOT DONE | No badge |
| I8 | 3 | FAIL | No dependency update config; workflow actions are pinned to tags (`@v4`), not commits |
| J1 | 1 | PASS | 2026-11-21. `npx vitest run tests/quality.test.ts` passes "every change is in the audit trail with the old value, the new value, who, when and the request (J1)": a patient edit, a note line edit, removal and put-back, a typed fact edit, a signature, a document blank, an approval and a setting each leave a row whose `changes` hold the field, the value before and the value after; the row's `request_id` equals the response's `X-Request-Id`. The role the app works as cannot rewrite the rows. A password change records no value |
| J2 | 1 | PASS | 2026-11-21. `npm run calls -- 3` printed `2026-11-21 14:23:39  Harbor Street Family Clinic (demo)  draft  stand-in (not a model)  sent 1136 characters, returned 2808  tokens not reported  0 ms  $0.000000  worked`. Size, time, tokens and cost are stored per call: `tests/modelcalls.test.ts` "what a model call cost (J2)" shows a provider's reported tokens priced at the operator's rates and added across a retry (2000 in, 250 out at 4 and 20 dollars per million is 0.013), and a provider that reports nothing stored as unknown. Not yet seen: a real provider's report |
| J3 | 2 | NOT DONE | No `PERFORMANCE.md`; nothing measured |
| J4 | 1 | PASS | 2026-11-21. The written list of every limit is `quality/LIMITS.md` (14 rows). No limit cuts work part way or shortens a value silently: `tests/pdf.test.ts` (a value longer than a PDF field allows is written whole and named), `tests/model.test.ts` "a long visit" (about 20,000 words drafted in parts, every line still traced), `tests/quality.test.ts` "an input that is too long is refused in plain words, never cut", `tests/modelcalls.test.ts` "the monthly ceiling" (an operator setting, warned from four fifths, refused before any call with the reason). Open: the web server's own 1 MB message for pasted text is not in plain words |
| J5 | 2 | PARTLY | `/healthz` exists and CI curls it. Logs are plain lines, not structured. A hung model call has no timeout of Scribe's own |
| J6 | 3 | NOT DONE | No trace export |
| K1 | 1 | PASS | 2026-11-21. `tests/structure.test.ts` "upgrading a database made by the first version (K1)": a database built at migration `001` with data, migrated through all 13 later files, is read by today's code with the old signature intact and the old approval still valid. Runs in CI on PGlite and PostgreSQL 17. No release exists yet, so the first schema stands in for "the previous release". One migration (`011`) renames a column; data is kept |
| K2 | 2 | NOT DONE | No `UPGRADING.md` |
| K3 | 1 | PASS | 2026-11-21. `git grep -n -i -E 'delete from\|\.delete\(' -- server scripts` prints 5 lines: `server/recordings.ts` (the organisation's own keep-for-N-days rule), three in-memory map entries in `server/engine/loginLimit.ts`, one browser cache in `server/views/layout.ts`. Each is on the reviewed list `quality/deletes.md`. The role the app works as has no DELETE right on any table (migration `014`); `tests/quality.test.ts` "nothing deletes a user's rows (K3)" checks the grants, scans the code, and shows a removed line is kept and can be put back |
| K4 | 3 | NOT DONE | No restore drill |
| K5 | 2 | NOT APPLICABLE YET | No release |
| L1 | 2 | PARTLY | A claims table is in `QUALITY-AUDIT.md`; no `quality/CLAIMS.md` and no check that every README bullet has a row |
| L2 | 2 | PASS (reviewed) | README reviewed against proof on 2026-11-21; three claims reworded. A review, not a check |
| L3 | 2 | PASS | CI job `compose` runs `docker compose up` in a fresh container and signs in: CI run 44941876880 and later runs on main (github.com/ajayjetty/scribe-staging/actions, private) |
| L4 | 2 | PASS | 2026-11-21. `node scripts/check-settings.mjs` prints `17 settings read in server/env.ts, the same 17 in .env.example, each marked required or optional`; in `npm run verify` and CI. It also fails if any file but `server/env.ts` reads `process.env` (one command-line password is excused by name). Shown to fail: with the `DATA_DIR` line removed it printed `.env.example does not list DATA_DIR, which server/env.ts reads` and exited 1. The check found `DATA_DIR` undocumented; it is now listed |
| L5 | 2 | NOT RUN | Link check not run |
| L6 | 2 | PASS, one line for the owner to confirm | 2026-11-21. `ls LICENSE SECURITY.md CONTRIBUTING.md CODE_OF_CONDUCT.md CHANGELOG.md` lists all five. The maintainer is named in `CONTRIBUTING.md` from the repository's own commit author; the owner should confirm that line, and how conduct reports reach him, before publishing |
| M1 | 2 | NOT RUN | No automated accessibility run |
| M2 | 3 | NOT DONE | No keyboard walk |
| M3 | 3 | NOT DONE | Contrast not measured |
| M4 | 1 | PASS | 2026-11-21. One responsive web app, no separate phone app. Fifteen screens measured in a browser tab set to 375 by 812: each page's full width was 375, so none needs sideways scrolling. Recorded with the method and its limit in `docs/manual-test-runs/2026-11-21.md`. There is no automated check yet that a new screen is measured |
| N1 | 2 | PASS after this pass | Every failing check here has a line in `KNOWN_ISSUES.md`, section "Against the quality standard" |
| N2 | 2 | PARTLY | Lines say what happens and what to do. "How often" is unknown and written as unknown |
| N3 | 2 | OWNER | Needs the owner's read before a release |
| N4 | 2 | PASS so far | Issues removed from the file so far were removed in the commit that added the test (for example Docker compose, password change) |

## Where that leaves Scribe

Level 1 (private build) needs 19 checks. Today: 17 pass and 2 do not apply (with reasons). **Every level 1 check passes or does not apply, so Scribe holds level 1 (private build) and no higher.** The automatic checks passed on the commit that completed it, `5119745`: https://github.com/ajayjetty/scribe-staging/actions/runs/44957870264 (a private repository). Level 2 has checks that fail or were not run, listed above; Scribe must not be described as holding level 2 or 3.
