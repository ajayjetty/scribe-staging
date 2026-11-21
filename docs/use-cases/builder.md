# Use case: a builder making their own product

> Every organisation, person, patient and visit in this walk-through is made up. It describes what the software in this repository does today; anything not built yet is marked "not yet". The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.

**The builder.** A two-person company wants to sell a documentation tool to physical therapy practices. They take Scribe as their starting point. The licence is MIT: they can sell what they build, hosted or installed.

## Day one: running

```bash
npm install
```

```bash
npm run demo
```

No key, no database server. The stand-in replays recorded drafts for the demo visits, so the whole flow works on a laptop on a train.

```bash
npm test
```

The tests need nothing either. That is the property to keep: every new model feature gets a stand-in path and a test that feeds the code a made-up model answer.

## Day two: making it theirs

| They want | They change |
|---|---|
| A physical therapy note format | One entry in `FORMATS` in `server/kinds.ts`: section names, and which part each plays (history, exam, assessment, plan) |
| A new typed fact, for example range of motion | A contract in `server/kinds.ts`, a table with the wall in a new migration, and the model's answer shape in `server/model/types.ts`. The wall test tells them if they forgot the row rule |
| A plan-of-care letter | A Word file with blanks in square brackets, uploaded in the app. New fields for blanks go in `FIELDS` in `server/paperwork.ts` |
| Their own model | `.env`: `MODEL_PROVIDER`, `MODEL_API_KEY`, `MODEL_NAME`, `MODEL_BASE_URL`. One place |
| Their own transcriber | `.env`: `TRANSCRIBE_PROVIDER` and its address |
| Their own look | `server/views/`: plain server-rendered pages, no client build |

## What they should not change

- **The checks.** `server/provenance.ts` decides whether a line's source words are really in the transcript. A product that weakens it loses the reason to trust the note.
- **The yes.** `server/approvals.ts` is a closed list of what needs a person's approval. Changing it means changing its test on purpose.
- **The wall.** It is what lets one installation serve many customers.

## What they are responsible for

Their own compliance, their own agreements with model vendors, their own clinical review, and their own wording. Scribe makes no claim of any compliance or certification, and neither does this repository on their behalf. CPT codes are not included and need a licence from the American Medical Association.

## What they get for free later

Each roadmap month lands as tested code with made-up examples: audio, PDF forms, coding support, standards-based export, prior authorization, work queues, analysis.
