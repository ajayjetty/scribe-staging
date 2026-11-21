# Clinician review protocol

No clinician has reviewed Scribe's output yet. This is the protocol for when one does, so that every review asks the same questions and the results can be compared and published with the reviewer's consent.

Everything reviewed is made up: the 40 visits of the evaluation set (`eval/visits.ts`) and the demo visits. No real patient data is used in a review.

## Who

A licensed clinician who writes clinical notes in their own practice. Record their profession and specialty, not their employer. Publish a name only with written consent.

## What they are given

For each visit in the sample:

1. The made-up transcript.
2. The drafted note, with the source words under each line, exactly as the app shows it.
3. The model's name. For a fair comparison between models, hide the name until the form is complete.

A sample is 16 visits: two of each kind, chosen by a fixed rule (the first and the fourth of each kind) so that reviews are comparable.

## The form, per visit

Answer each with yes, no, or partly, and a short note where the answer is not yes.

| # | Question |
|---|---|
| 1 | Does every line of the note say what its source words say? (List any line that misreads its source.) |
| 2 | Is anything in the transcript that belongs in the note missing? (List it.) |
| 3 | Is anything in the note that was not said? (List it. The app should already have marked it.) |
| 4 | Is each line in the right section? |
| 5 | Are the typed facts (medicines, vitals, problems, plan items) correct and complete? |
| 6 | Would you sign this note after your own edits? How many lines would you change? |
| 7 | Is the wording what you would write? (Style only; does not count against accuracy.) |

Then, for the paperwork made from that note (referral letter, prior-authorization letter, patient summary, code suggestions):

| # | Question |
|---|---|
| 8 | Is every filled value correct, and is its stated source the right one? |
| 9 | Is the patient summary something you would hand to a patient? What would you change? |
| 10 | Are the suggested codes reasonable suggestions for a coder to consider? (Suggestions only.) |

## What is recorded

One file per review in `docs/clinician-reviews/`: date, reviewer's profession and specialty, the model reviewed, the sample, the answers, and the reviewer's overall comments in their own words. Counts are reported as counts. No percentage is published from fewer than two reviewers.

## What a review is not

It is not validation, certification or clearance of any kind, and must never be described as one. It is one clinician's reading of made-up visits. Scribe gives no medical advice, makes no diagnosis and is not a medical device, and the clinician who uses it reviews and signs every note.

## Status

First review: not done. Waiting on a clinician. Recorded here when it happens.
