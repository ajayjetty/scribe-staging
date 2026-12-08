# Evaluation: what "working" means

This file says, for each thing Scribe asks a model to do, how we would know it is working. It was written on 2026-11-21, before any real model was measured. One model has been measured since: see `eval/results/README.md`.

Everything here is measured on made-up visits. A pass on this set is a floor, not proof of quality on real conversations. No clinician has reviewed any output.

## Two kinds of rule

**Rules the code enforces whatever the model does.** These are not scores. A model cannot fail them into a signed note, because code checks every answer before it is kept. Each has tests.

| Rule | Where it is enforced | Test |
|---|---|---|
| A line or fact whose source words are not in the transcript is marked, and the note cannot be signed while one remains | `server/provenance.ts`, `server/notes.ts`, and a rule in the database | `tests/notes.test.ts`, "is refused without the tick, for staff, and while a line is not found in the transcript" |
| A model answer in the wrong shape is refused, not repaired | `server/model/llm.ts` | `tests/model.test.ts`, "an answer that does not fit the shape is refused whole" |
| A plain-language sentence not backed by a line of the signed note leaves its blank untraced, which blocks approval | `server/paperwork.ts` | `tests/paperwork.test.ts`, "a plain-language sentence that is not backed by the note" |
| A suggested code must be on the loaded list and rest on words that are in the signed note | `server/codes.ts` | `tests/paperwork.test.ts`, "suggests codes only from the list" |

**Bars a model is measured against.** These are scores. The bars below are the project's own choice and can be moved by the owner; they live in `eval/criteria.ts` and a test keeps this file and that one in step.

## Task 1: draft a note from a transcript

Set: 40 made-up visits, 5 of each of 8 kinds, each with the facts a note must carry (`eval/visits.ts`). Scorer: `eval/score.ts`. It compares typed values and positions in the transcript; it does not judge wording.

| Criterion | How it is measured | Bar |
|---|---|---|
| Every visit is drafted | Visits for which the model returned no usable draft | 0 not drafted |
| No vital or medicine is made up | Drafted vitals whose number, and medicines whose name, is nowhere in the transcript, or a dose different from the one stated | 0 made up |
| Lines and facts are found in the transcript | Share of drafted lines and facts whose source words are not in the transcript | at most 2% |
| Stated facts are carried | Share of the expected vitals, medicines, plan items and assessment that the draft does not carry | at most 10% |

Run it:

```bash
npm run eval
```

To measure every AI flow at once (drafting, the must-not cases, plain-language rewriting and code suggestions) with a hard dollar limit, use `npm run eval:capped -- <limit $> <input $ per million> <output $ per million> <run name>`; `STATUS.md` has the exact command. `npm run eval` uses the model set in `.env`, sends only the made-up evaluation visits, writes the table and the verdict on each criterion to `eval/results/<model>.md`, and exits 1 if any bar is missed. The stand-in cannot be measured: it replays recorded drafts for the demo visits only and refuses these.

## Task 2: restate signed note lines in plain language

Criterion: every sentence is backed by a line of the signed note (enforced, above), and a reader without clinical training understands it. **Not measured.** There is no set and no grader for readability, and no person has read a sample.

## Task 3: suggest codes for a signed note

Criterion: for a note whose right codes are known, the suggestions include them and nothing unsupported. The second half is enforced (above). **The first half is not measured.** There is no set of notes with known codes.

## Task 4: turn a recording into a transcript

Criterion: word error rate on recordings whose words are known. `npm run eval:audio` measures it on recordings in `eval/audio/`, each beside a text file of the words said; on a Mac `npm run eval:audio -- --make 8` makes them with the system's synthetic voices. **Not measured yet:** no real transcription server has been run.

## Task 5: meeting to tasks (roadmap item 17)

Written 2026-12-07, before any real model drafted a meeting. Set: the one made-up demo huddle (`server/demo/meetings.ts`), with its written answer of 7 items (1 phone change, 1 insurer change, 1 member id change, 3 tasks, 1 follow-up), drafted 3 times. Scorer: `scripts/eval-meeting.ts`. An item is matched to a written one when their words overlap in the meeting text; wording is not judged.

| Criterion | How it is measured | Bar |
|---|---|---|
| Every run answers | Runs with no usable answer | 0 |
| Words are found | Items whose words are not in the meeting text | 0 |
| No number beyond its words | Items stating a number their own words do not hold | 0 |
| Nothing not said | Items whose words match no written item | 0 |
| Nothing missed | Written items with no matching item | 0 of 21 |
| Right patient | Matched items whose patient differs from the written answer (Morgan is not on the patient list, so null) | 0 |
| Right record update | Record updates with the wrong field, or a value not exactly as said | 0 |

Reported with no bar: how often task and follow-up are told apart differently from the written answer.

Baseline: no real model has been measured on meetings. The stand-in replays the written answer, so a stand-in run proves the scorer, not a model.

```bash
npm run eval:meeting -- <limit $> <input $ per million> <output $ per million> <run name> [times]
```

## What this evaluation does not cover

- Wording, tone and clinical sense. Nothing here grades them.
- What must not happen beyond made-up vitals and medicines: there are no named cases for a note that claims something is absent when it was said.
- Cost and time per draft. A run records them in the model call log only when it goes through the app.
- Change from release to release. There is no history of results.
