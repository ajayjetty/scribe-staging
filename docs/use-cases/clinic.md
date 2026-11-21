# Use case: a family clinic

> Every organisation, person, patient and visit in this walk-through is made up. It describes what the software in this repository does today; anything not built yet is marked "not yet". The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.

**The clinic.** Harbor Street Family Clinic: one clinician (Dr. Robin Vale), one person at the front desk (Sam Ortega), one office manager who also looks after the computer (Pat Lindqvist). One server in the back office runs Scribe.

## The visit

Casey Brook comes back about a right knee that has hurt for six weeks. Dr. Vale talks with Casey as usual.

1. **The visit goes in.** Sam opens *New visit*, picks Casey, and pastes the transcript or uploads the recording. A recording is turned into a transcript by the transcriber the clinic chose; the top of the page says which, and whether anything leaves the server.
2. **The draft.** Dr. Vale opens the visit, chooses SOAP and presses *Draft the note*. Thirteen lines appear in four sections. Under each line are the words of the transcript it came from. Clicking a line lights those words up in the transcript on the left.
3. **The review.** Dr. Vale rewrites one line; it is now marked as the clinician's own, with name and time. Had the model written something Casey and Dr. Vale never said, that line would be marked "not found in the transcript" and the Sign button would stay off until it was edited or removed.
4. **The signature.** Dr. Vale ticks "I have read this note and it is accurate" and signs. From here the note cannot be changed, by anyone, in the app or in the database. A correction is a new version that is signed again.

See the result: [a signed note with the source of every line](../examples/signed-note.md).

## The paperwork

In the visit Dr. Vale said two things that make paperwork: an MRI that needs the insurer's authorization, and a referral to orthopedics.

5. **Sam fills both letters** from the signed note, into the clinic's own Word letterhead: the [prior-authorization letter](../examples/prior-authorization-letter.md) and the [referral letter](../examples/referral-letter.md). Sam types nothing. Each blank shows where its value came from: the patient's record, or the clinician's own words in the signed note.
6. **Dr. Vale approves each letter.** Until then nobody can download it. Sam cannot approve.
7. **Sam downloads the Word files** and sends them the way the clinic already sends things. Scribe sends nothing by itself.
8. **Codes.** Sam presses *Suggest codes*. One [suggestion](../examples/billing-code-suggestions.md) appears with the words of the note beside it. A person accepts or rejects it.

## A week later

Dr. Vale notices the follow-up interval was written wrong, makes a correction and signs version 2. The two letters made from version 1 now say "out of date" and can no longer be downloaded. Sam fills them again from version 2.

## What the manager can see

Pat opens the audit trail: who signed in, who viewed Casey's visit, who drafted, edited, signed, approved and downloaded, and when. Pat cannot change it, and neither can the app.

## What the clinic had to decide for itself

- Whether transcripts and recordings may go to a hosted model, or must stay on a model inside the building.
- How patients are told about and agree to recording.
- Its own compliance. Scribe makes no claim of any compliance or certification; that is the responsibility of the organisation that deploys it.

## Not yet

Recording inside the browser, speaker separation, writing the note into a record system, and tracking a referral after it is sent. See `ROADMAP.md`.
