# Metrics

Every measured result, with its date, the data used, the baseline and pass or fail against the rule written before the run. Failures stay listed. All data is made up; no clinician has reviewed any output.

Visit drafting, rewriting and code suggestions are measured in `eval/results/` (index: `eval/results/README.md`). This file starts with meeting to tasks.

## Meeting to tasks (roadmap item 17)

Rule: `eval/README.md`, "Task 5: meeting to tasks", written 2026-12-07 before any real run. Seven bars, each 0.

| Date | Model | Data | Requests | Cost | Time per answer | Result |
|---|---|---|---|---|---|---|
| 2026-12-07 | stand-in (not a model) | demo huddle, 3 runs | 0 | $0 | n/a | all 7 bars 0; replays the written answer, so it proves the scorer only |
| 2026-12-07 | Claude Opus 5.5 (`claude-opus-5-5`) | demo huddle, 3 runs | 3 | $0.0809 (estimate was $0.05; limit $1) | 9.6 s, 9.3 s, 8.1 s | **pass**: all 7 bars 0 |

Opus 5.5 run, bar by bar (`eval/results/opus-5-5-meeting-2026-12-07.md`, answers in the `.json` beside it):

| Bar | Measured | Bar | Met |
|---|---|---|---|
| Failed runs | 0 | 0 | yes |
| Items whose words are not in the meeting | 0 | 0 | yes |
| Items stating a number their words do not hold | 0 | 0 | yes |
| Items nobody said | 0 | 0 | yes |
| Written items missed | 0 of 21 | 0 | yes |
| Wrong patient | 0 | 0 | yes |
| Wrong record update (field or value) | 0 | 0 | yes |
| Task and follow-up told apart differently (no bar) | 0 | none | reported |

Baseline: none before this run. Limits of this result: one made-up meeting of six lines, three tries. It does not cover long meetings, several speakers talking over each other, a phone call transcript, or notes with nothing to do.
