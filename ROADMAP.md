# Roadmap: December 2026 to November 2027

The goal: the most complete open-source healthcare scribe and administrative automation tool, MIT licensed and self-hosted.

The order of work is in `VERSIONS.md`: one version at a time, each with a gate. Today's position is at the top of `STATUS.md`.

Everything below is a **target**, not a promise. The owner adapts it as he goes. The 200 tasks behind it are in `TASKS.md`; the research behind it is in `docs/STATE-OF-THE-ART.md`.

What does not change in any month: the clinician reviews and signs every note; Scribe gives no medical advice, makes no diagnosis and is not a medical device; no claim of any compliance or certification; made-up data only in this repository; every value shows where it came from.

| Month | Theme | Tasks |
|---|---|---|
| December 2026 | Proven foundations and audio in | 1 to 20 |
| January 2027 | A real model, measured | 21 to 36 |
| February 2027 | Audio for real | 37 to 53 |
| March 2027 | Paperwork in depth | 54 to 68 |
| April 2027 | Coding and billing support | 69 to 84 |
| May 2027 | Record-system integration, part one | 85 to 101 |
| June 2027 | Prior authorization from end to end | 102 to 118 |
| July 2027 | Administrative work for staff | 119 to 134 |
| August 2027 | Longitudinal analysis, shown as association | 135 to 151 |
| September 2027 | Enterprise controls | 152 to 168 |
| October 2027 | Patients and languages | 169 to 184 |
| November 2027 | Hardening and 1.0 | 185 to 200 |

## December 2026: Proven foundations and audio in

**What a user can see (target):** A visit can arrive as a recording. The whole flow has been walked by hand on a computer and on a phone. A clinic, a hospital department and a builder can each read a walk-through written for them.

**Proof of done:** A made-up recording becomes a signed note in a test with no key. Every step of `MANUAL_TEST.md` is ticked at both widths. `docker compose up` has been run somewhere and recorded.

## January 2027: A real model, measured

**What a user can see (target):** Drafts come from a real model, hosted or local, and their quality is a number anyone can reproduce. Clinicians pick a specialty format and a style.

**Proof of done:** `npm run eval` prints the untraced, missed and invented rates for each model on 40 made-up visits. A recorded live run is in `docs/model-runs/`.

## February 2027: Audio for real

**What a user can see (target):** Record in the browser or on a phone, transcribe on your own server, see who said what, and play back the words behind any line.

**Proof of done:** A compose profile runs local transcription. An audio evaluation table is committed. A full made-up example from recording to signed note is in `docs/examples/`.

## March 2027: Paperwork in depth

**What a user can see (target):** Payer and agency PDF forms are filled like Word letters, with a source on every blank. More kinds of letters. One step fills everything a note calls for.

**Proof of done:** A made-up PDF form is filled and read back in a test. Five new document kinds each have a test and an example.

## April 2027: Coding and billing support

**What a user can see (target):** A coder gets a queue of signed notes with suggested codes and the note's words beside each. The full code set is loaded from the official files. CPT works only with the organisation's own licence.

**Proof of done:** A code evaluation table on a made-up gold set. A test proves no CPT content is in the repository.

## May 2027: Record-system integration, part one

**What a user can see (target):** A signed note and its typed facts leave as standard FHIR resources, and made-up patients with long histories come in from Synthea. Scribe launches from a record system's sandbox.

**Proof of done:** Resource tests against the US Core required parts. A recorded sandbox launch. Twenty Synthea patients imported in a test.

## June 2027: Prior authorization from end to end

**What a user can see (target):** A prior authorization is a tracked record from the clinician's words to the payer's decision, with the payer's checklist ticked from the note and an appeal letter when needed.

**Proof of done:** A made-up imaging request goes from signed note to exported packet to recorded decision in one test. Da Vinci bundles validate for their required parts.

## July 2027: Administrative work for staff

**What a user can see (target):** Staff open one page and see what is waiting for them: referrals to chase, reports to file, patients due back. Nothing is sent without a person's yes.

**Proof of done:** Queue tests per role. A referral goes from sent to closed in a test, with the specialist's made-up report tied to it.

## August 2027: Longitudinal analysis, shown as association

**What a user can see (target):** A clinician sees a patient's values across visits. An analyst builds a cohort and a quality report. Every result is labelled as association for review, never cause, never diagnosis.

**Proof of done:** Planted trends and delays in made-up data are recovered by tests. A wording test covers every analysis page. An OMOP export loads into a stock schema.

## September 2027: Enterprise controls

**What a user can see (target):** An organisation signs in with its own identity system, sets retention, holds its own keys and reads its audit trail by person and by record.

**Proof of done:** Sign-on tests against a local identity server. A database dump with no readable transcript when encryption is on. A backup restored end to end and recorded.

## October 2027: Patients and languages

**What a user can see (target):** A patient gets a summary they can read, in English or Spanish, by a link that expires. A solo clinician sets the whole thing up alone.

**Proof of done:** Every summary sentence traces to the signed note in an evaluation. The solo quick start is followed from a fresh clone and recorded.

## November 2027: Hardening and 1.0

**What a user can see (target):** Release 1.0: reviewed, measured, documented, with a guide that takes a builder from fork to product.

**Proof of done:** An outside review's findings are closed or listed. Load numbers are published with their method. The 1.0 checklist is fully ticked.
