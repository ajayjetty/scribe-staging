# Deliberate breaks (C4)

A test suite that cannot fail proves nothing. On 2026-11-21, at commit `5119745`, three core lines were broken one at a time, the whole suite was run each time, and the file was put back from git. Repeat it with a clean tree:

```bash
sh scripts/deliberate-breaks.sh
```

Each break changes one line. The tests named are the ones that went red; all 176 pass without the break.

## 1. The wall always opens organisation 1

`server/wall.ts`: the organisation set for the transaction was changed from the signed-in person's to a fixed `1`.

Result: **15 tests failed in 12 files.** Among them:

- `tests/wall.test.ts`: the wall > shows each organisation only its own patients, visits and people
- `tests/http.test.ts`: a signed-in clinician > gets 'not found' for another organisation's visit, patient and document, whatever id is asked for
- `tests/output.test.ts`: a note on paper and as a file > another organisation gets 'not found' for both
- `tests/review.test.ts`: what changed before signing > another organisation cannot open it
- `tests/editing.test.ts`: editing a patient > is checked against the contract, recorded, and never reaches another organisation's patient
- `tests/formats.test.ts`: an organisation's own format > is added by an admin only, and belongs to that organisation alone

## 2. Words that are not in the transcript count as found

`server/provenance.ts`: where `locate` gives back "not found", it was made to give back a place in the transcript.

Result: **11 tests failed in 7 files.** Among them:

- `tests/provenance.test.ts`: where the words came from > does not find words that were never said, however close
- `tests/notes.test.ts`: drafting > marks a line whose words are not in the transcript, and a fact too
- `tests/notes.test.ts`: signing > is refused without the tick, for staff, and while a line is not found in the transcript
- `tests/model.test.ts`: a model's draft > keeps what the transcript supports and marks what it does not
- `tests/paperwork.test.ts`: paperwork > a plain-language sentence that is not backed by the note makes its blank untraced, which blocks approval
- `tests/eval.test.ts`: the scorer > counts a line whose words were never said, a missed fact, and a made-up vital and medicine

## 3. A signed note is always called intact

`server/notes.ts`: the comparison of a signed note with its fingerprint was replaced by `true`.

Result: **1 test failed.**

- `tests/quality.test.ts`: a signed note's fingerprint is checked, not only stored > a note changed behind the app's back is flagged on screen and can no longer be exported, filled from, approved from or downloaded from

One test catches this break. It checks five places in turn (the screen, export, filling a document, approving one, downloading one), but it is still a single test.

## What this does not show

Three breaks are a sample, not a score. No mutation testing has been run, so the share of possible breaks the tests would catch is unknown.
