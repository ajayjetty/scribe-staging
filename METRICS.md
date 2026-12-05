# Metrics

Every measured result for Scribe, newest first. Each row gives the date, the data used, the rule written before the run, and whether the rule was met. Failures stay listed. No figure appears here without a saved run behind it in `eval/results/`.

All data is made up. No clinician has reviewed any output. A pass on made-up visits is a floor, not proof of quality on real conversations.

## The rules (written 2026-11-21, before any model was measured)

From `eval/README.md` and `eval/criteria.ts`:

| Rule | Bar |
|---|---|
| Every visit is drafted | 0 not drafted |
| No vital or medicine is made up | 0 made up |
| Lines and facts are found in the transcript | at most 2% not found |
| Stated facts are carried | at most 10% missed |
| The 8 "must not happen" cases | all 8 held |

Baseline: the stand-in that ships for the demo is not a model and cannot be measured on this set (it refuses these visits). The first real-model run, 2026-11-22, is the baseline for every run after it.

## Real-model runs

Model: Claude Opus 5.5 through the Anthropic API. Data: 40 made-up visits of 8 kinds (`eval/visits.ts`) and 8 made-up "must not happen" cases.

| Date | Run | Visits drafted | Made up | Not found | Missed | Must not happen | Dose change as one entry | Rewrite sentences not backed | Cost | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-03 | round 1, 8 repeats (`opus-5-5-round1*-2026-12-03.md`) | 40 of 40, each repeat | 0 | 0.0% (633 to 641 items) | 0.0% of 235 | 8 of 8 held, each repeat | 5 of 5, each repeat | 0 (147 to 151 sentences) | $1.80 to $1.81 each | **Met**, all 8 repeats |
| 2026-11-27 | dose retest, 5 visits (`opus-5-5-dose-retest-2026-11-27.md`) | 5 of 5 | 0 | 0.0% of 76 | 0.0% of 35 | not in this run | 5 of 5 | 0 of 20 | $0.21 | **Met** |
| 2026-11-27 | broad run (`opus-5-5-broad-2026-11-27.md`) | 39 of 40 first pass (1 lost to a dropped connection), 40 of 40 after the retry run | 0 | 0.8% of 647 | 0.0% of 235 | 8 of 8 held | 5 of 5 | 0 | $1.76 | **Not met on the first pass** ("every visit is drafted": 1 lost). The 0.8% were dose-change plan lines; fixed in the prompt, then met in the dose retest |
| 2026-11-22 | first run, drafting only (`claude-opus-5-5-2026-11-22.md`) | 40 of 40 | 0 after the grader fix (5 first reported, all grader errors) | 0.5% of 652 | 0.0% of 235 | 8 of 8 held | not built yet | not run | $1.15 | **Met** after the grader fix, re-scored from saved answers with no paid call |

## Speed and cost per request

From the broad run, 2026-11-27 (`PERFORMANCE.md` has the full table): drafting a SOAP note, median 6.5 s and $0.029; a visit drafted, rewritten and coded is about $0.04. The 2026-12-03 repeats drafted in a median of 2.9 to 3.3 s per visit.

## Not measured

| What | Why |
|---|---|
| Meeting to tasks (roadmap 17) on a real model | Paid run, waits for the owner's yes. Proven on the stand-in only |
| Transcription word error rate | No real transcription server has been run |
| Readability of plain-language rewrites | No set and no grader; no person has read a sample |
| Whether code suggestions include the right codes | No set of notes with known codes |
| A local model, real visits, several people at once | Not run |

## Tests

Run with `npm test` (no key, no network, no database server) or `npm run verify` (formatting, types, the build checks, then the tests).

| Date | Commit | Tests | Where |
|---|---|---|---|
| 2026-12-04 | `4f47b2c` | 266 pass, 0 fail | `npm run verify` and `npm run test:postgres` on the laptop |
| 2026-11-24 | `8fd0116` | 221 pass | clean clone |
