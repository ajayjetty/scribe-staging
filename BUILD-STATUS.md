# Meeting to tasks

Branch `build/b17-meeting-tasks`, cut from Scribe `v2-work` at `4f47b2c` on 2026-12-05.

## What it does
A huddle, call or set of meeting notes is drafted into tasks, follow-ups and patient record updates (phone, insurer, member id). Each proposal carries the exact words it came from. Staff accept or drop each one. A record update changes the record only on accept, with before, after and the words in the audit trail. Nothing is sent. Pages: `/meetings`, `/meetings/:id`, `/tasks`. Migration 025.

## Where it stands
| Check | State | Proof |
|---|---|---|
| Built | Yes, 2026-12-04 | commits `cc56a64`, `44366c5` on `v2-work` |
| Free tests | All checks pass, 266 of 266 tests, 2026-12-07 (54.8 s) | `npm run verify` through run-heavy.sh, one worker |
| Pass rule | Written 2026-12-07, before any real run | `eval/README.md`, "Task 5: meeting to tasks" |
| Scorer proof | Stand-in, 3 runs, $0, all 7 bars at 0 | `eval/results/standin-meeting-2026-12-07.md` (replays the written answer: proves the scorer, not a model) |
| Real-model test | Not run | command below, for the orchestrator |
| Hand test | Not run | |
| Open or closed | Open | |

## Pass rule (written before the run)
Set: the made-up demo huddle, 7 written items, drafted 3 times. All bars are 0: failed runs, words not found, numbers beyond their words, items not said, items missed (of 21), wrong patient, wrong record update. Task versus follow-up differences are reported with no bar.

Baseline: none. No real model has drafted a meeting. The 2026-12-03 real round ($1.81) covered visit drafting only.

## The real-model check, for the orchestrator to run
Model: Claude Opus 5.5 (`claude-opus-5-5`), priced as in the repo's earlier runs: $4 per million input tokens, $20 per million output.
Requests: 3. Estimated cost: about $0.05 (each request about 1,300 tokens in and 450 out, from the prompt and the written answer's size). Hard stop: $1; a request is sent only if the most it could cost still fits.
Run from `~/Desktop/Claude Projects/OpenJetty-work/builds/b17-meeting-tasks`; the key is read into this one command only:

```bash
MODEL_PROVIDER=anthropic MODEL_NAME=claude-opus-5-5 MODEL_API_KEY="$(sed -n 's/^ANTHROPIC_API_KEY=//p' ~/OpenJetty-local/local.env | tr -d '"')" npm run eval:meeting -- 1 4 20 opus-5-5-meeting-2026-12-07 3
```

Writes `eval/results/opus-5-5-meeting-2026-12-07.md` and `.json`; exits 1 if any bar is missed. Commit both files; the result goes in METRICS.md.

## Only Ajay decides
- The paid real-model meeting check (above).
- Whether staff may accept insurer and member id changes (open question in `docs/plans/17-meeting-to-tasks.md`).

## Publishing files
README.md, CHANGELOG.md and STATUS.md exist in the repo. METRICS.md is written with the first real measured meeting result.
