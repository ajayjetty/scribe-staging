# Changelog

What changed, for people who run Scribe. Newest first. Nothing has been released yet: everything below is in the private staging copy and has no version number.

When a release is made, its section says what a person upgrading must do, and every schema change is a new file in `migrations/` that runs by itself on start.

## Not released

### What it does today

- Draft a note from a visit transcript (typed, pasted, a text or Word file, a caption file, or a recording), in one of nine built-in formats (SOAP, history and physical, DAP, progress note and five specialty formats) or in a format an organisation defines.
- Every line and typed fact of a draft carries the words of the transcript it came from. A line whose words are not found is marked, and the note cannot be signed until a clinician deals with it.
- The clinician edits, then signs. A signed note is fingerprinted and checked each time it is read. A correction makes a new version; the old one is kept.
- Fill Word and PDF templates from a signed note, with a source on every blank; a person approves each document before it can be exported.
- Suggest codes from a loaded list, each resting on words of the signed note. Suggestions only.
- A wall between organisations in the database, an audit trail with the value before and after each change, and a log of every model call with its size, time and cost.
- Runs with one command on made-up demo data with no key. A stand-in replays recorded drafts for the demo visits; it is not a model.

### Recent

- Meeting to tasks: notes or a transcript of a huddle, call or staff meeting are drafted into tasks, follow-ups and patient record updates (phone, insurer, member id), each with the words it came from. Each is accepted or dropped by a person; a record update changes the record only on accept and goes into the audit trail. Pages `/meetings` and `/tasks`. Migration `025`. Not yet run on a real model.
- Word templates: blanks drawn as underscores, optional blocks kept only when the note calls for them, medication and problem lists as table rows, letterheads left untouched unless a blank is marked in them.
- A document filled again keeps the earlier one, marked replaced. A second, different clinician can be required for chosen document kinds. A recipient directory fills letters.
- A long recording is uploaded in parts and goes on after a dropped connection.
- `METRICS.md` lists every measured result with its rule and verdict.
- A spoken compound number such as "twenty five" no longer also counts as 20 and 5 in the source check.
- The sign-in form refuses posts from other sites.
- `.env.example` lists the database password, and the setup steps say to start from a fresh database volume.
- A dose change is one medicine with a typed current dose and new dose, each tied to its own words. Separate entries at different doses block signing.
- A figure that is not in a line's own source words blocks signing.
- Model and transcription calls time out and say so. The server log is one line of JSON per event.
- The README quickstart was checked from a clean clone.

### Not done, and said plainly

- One real model has drafted the made-up evaluation once (`PERFORMANCE.md`). No recording has been transcribed by a real transcription server.
- No clinician has reviewed any output.
- See `KNOWN_ISSUES.md` for the full list and `quality/EVIDENCE.md` for what has been proven.

### Schema

Migrations `001` to `025`. None drops a table or a column; `011` renames one column. A test builds a database from the first migration alone, fills it, runs the rest, and reads it with today's code.
