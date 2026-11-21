# Known issues

Stated plainly, so nobody finds them the hard way. Dated 2026-11-20.

## Not verified yet

- **The Docker compose path has only been run in continuous integration.** Every push runs `docker compose up` on a hosted runner and signs in on the demo data (first green run 2026-11-21). Nobody has run it by hand on their own machine yet, and it has not been run with `DEMO_MODE=0` or behind a reverse proxy.
- **No real transcription server has been run.** The transcription provider is tested against a fake server only. The default stand-in is not speech recognition: it recognises the made-up demo recordings, which are plain tones, and refuses everything else.
- **No call to a real model has been made.** The Anthropic and OpenAI-compatible providers are written and type-checked, and the path after a model answers is tested with a made-up answer. Nobody has yet run a draft with a live key.
- **No clinician has reviewed the output.** The demo transcripts and recorded drafts were written by the builders, not by clinicians.
- **Scanned PDFs.** A PDF with no text layer is refused. There is no OCR.

## Not built yet

- **Live audio.** A visit can be recorded in the browser (start, pause, resume, stop, discard) and uploaded when the visit is saved, or a recording or caption file (.vtt, .srt) can be uploaded. Browser recording was tested with a synthetic tone, not a real microphone, and not on a phone's own browser. A recording lives in the page until saved: closing the page loses it, and there is no chunked or resumable upload yet. Scribe does not separate voices itself: when a transcriber or a caption file labels speakers, a person names them before drafting. Times in the recording are known only from caption files or from a transcriber that returns timed segments. The paid scribes capture the conversation as it happens; this is still the largest gap.
- **Playing a kept recording from a note line** is wired (the player jumps to the line's time) but has only been tested as far as the page and the audio route, not by ear in a browser.
- **Adding Scribe to a phone's home screen** is written (a manifest and an offline page that keeps no patient data) and tested at the level of the files served. The offline worker did not register in the browser the builders used, so installing and going offline are unproven.
- **The word list only fixes letter case and spelling of words the transcriber already heard correctly.** It cannot correct a word heard as a different word. When it changes anything, the times for that transcript are dropped.
- **No connection to any health record system.** Nothing is read from or written to one. Export is a Word file that a person handles.
- **Sending.** Scribe does not fax, email or submit anything. That is on purpose for now.
- **A Word letter as PDF is plain.** It can be downloaded as a PDF of its text, without the letterhead or layout of the Word file. Letters outside the Western alphabet are written as "?" in that PDF. The Word file itself is always complete.
- **New default templates reach new organisations only.** An organisation made before the five extra document kinds were added keeps its first three templates until an admin uploads more.
- **Password reset.** A person can change their own password, which signs them out everywhere else. A forgotten password still needs an admin to remove the person and add them again. There is no second sign-in factor and no single sign-on.
- **Removing a patient or a visit.** Details can be edited (a visit's until its note is signed), but nothing can be removed.
- **CPT codes.** Not included: the code set is owned by the American Medical Association and needs a licence. Code suggestions use a short starter list of ICD-10-CM codes (`server/codes/icd10Starter.ts`), not the full set. Check every code against the current official release.
- **Uploaded Word templates must use square brackets** for blanks. Blanks written as underscores or in other marks are not found.
- **PDF forms: text fields only.** A fillable PDF's text fields are filled; tick boxes, choices and signatures are left for a person, and the page lists them. A scanned or flat PDF with no fields cannot be filled. The on-screen preview of a PDF form is a list of its fields, not the page.
- **Languages.** English only.
- **Encryption at rest.** The app does not encrypt the database. Use disk or volume encryption on the server.
- **Retention.** Nothing is ever deleted by the app, and there is no tool to remove a patient's data on request.
- **Model refusal fallback.** If the Anthropic model declines a request, the draft fails with a plain message. No second model is tried.

## Limits to know about

- **The stand-in is not a model.** For anything other than the demo visits it only sorts the transcript's own sentences by simple rules. It shows the flow and nothing more.
- **The source check finds exact words.** It proves a line points at words that were said. It does not prove the line's wording is a fair reading of those words. That judgement is the clinician's, which is why the clinician signs.
- **A line edited by the clinician is marked "clinician"** and is no longer tied to the transcript. That is by design: it is the clinician's own statement.
- **The plain-language summary** in stand-in mode is the note's own lines, not a rewrite. With a real model each rewritten sentence must point at words of the signed note, or the blank is marked and blocks approval.
- **Sign-in limits are kept in memory.** They reset when the app restarts and are per app process. Run one app process, or put a rate limit on your reverse proxy.
- **The app's own database login can do anything.** The wall binds the role the app switches to for each request. The login is used for sign-in lookup, migrations and seeding. Keep `DATABASE_URL` secret.
- **The no-Docker mode runs one database transaction at a time.** It is for demos and tests, not for a busy server.
- **Removing a person** stops their sign-in at once, but their name stays on what they signed and in the audit trail.
- **Record numbers in addresses count up across all organisations.** The wall stops anyone opening another organisation's record, but the gaps in the numbers hint at how many records others have made.
- **Demo mode** shows the demo sign-ins and their shared password on the sign-in page. Never put real data in a server started with `DEMO_MODE=1`.

## Against the quality standard

Scribe has been checked against the project's quality standard (84 checks, three levels). It does not yet hold the first level. Every verdict is in `quality/EVIDENCE.md`; the plan is in `QUALITY-AUDIT.md`. The checks that fail today:

- **The stand-in decides by matching words (A4).** It sorts sentences into sections by cue words and suggests codes by matching terms. It is labelled "not a model" everywhere, but it is still code reading words to decide meaning, which the standard forbids. What to do: do not treat stand-in output as anything but a demonstration of the screens.
- **Removing something deletes it (K3).** A redrafted draft, a removed note line and a removed typed fact are deleted, not marked. A signed note is never affected. What to do: nothing; know that a removed draft line cannot be brought back.
- **Some things fail quietly (B5).** A model line that names a section the format does not have is filed in the first section without saying so. A value longer than a PDF form field allows is cut. What to do: read drafts and filled PDF forms with that in mind.
- **The audit trail does not keep old and new values (J1).** It records who changed which record and when, not what the value was before and after.
- **Model cost is not recorded (J2).** Size and time are.
- **Some limits cut without telling (J4):** the PDF field length above, and the word list given to a transcriber as a hint is cut at 800 characters.
- **More than one piece of code writes to the same table (A6).**
- **No test migrates an older database up (K1),** and one migration renames a column.
- **No check that every table is typed by contract or reviewed (B3), no check on module boundaries (A2).**
- **Seven newer screens were not checked at phone width (M4):** settings, formats, model use, account, templates, people, what changed.
- **Level 2 and 3 gaps,** among them: no real-model run (C6, D2), tests never shown to fail by breaking the code (C4), no written success criteria for the evaluation (D1), no secret scan or name guard in CI (H1, H4), no licence list (I2), no code of conduct, changelog or named maintainer (L6), no accessibility run (M1), no export or erase of a patient's data (H6), no measured cost or latency (J3).
