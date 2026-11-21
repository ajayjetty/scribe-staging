# Use case: a referral coordinator's morning

> Every organisation, person, patient and visit in this walk-through is made up. It describes what the software in this repository does today; anything not built yet is marked "not yet". The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.

This is the administrative angle: the work that follows the visit and usually lands on staff, not on the clinician.

**The person.** Sam Ortega coordinates referrals and insurer paperwork at Harbor Street Family Clinic. Before Scribe, each letter meant opening the chart, reading the note, and retyping the patient's details, the reason, the findings and the medications into a letter.

## 8:30. What was signed yesterday

Sam opens *Visits*. Each visit shows the state of its note: not drafted, draft, or signed. Sam can only work from signed notes; the software refuses to make a document from a draft.

## 8:35. The knee visit

The signed note for Casey Brook has two plan items that the clinician said aloud, each stored as a typed record with the clinician's words:

| Kind | What | The clinician's words |
|---|---|---|
| prior authorization | MRI of the right knee without contrast | "I would like to order an MRI of the right knee without contrast. Your insurer will need a prior authorization for that" |
| referral | Orthopedics | "I am also going to refer you to orthopedics for an evaluation of the knee." |

## 8:36. Two letters, no typing

Sam picks *Prior-authorization letter* and presses *Fill this document*. Fourteen blanks are filled. The page lists each one with its value and its source, problems first:

- Patient name, date of birth, member id, insurer: from the record on file, with the table and column named.
- Service requested: from the signed note, with the clinician's sentence quoted.
- Clinical summary and plan: the signed note's own lines.

The result: [the letter and its table of sources](../examples/prior-authorization-letter.md). Then the same for the [referral letter](../examples/referral-letter.md), eighteen blanks.

## 8:40. A blank the record cannot fill

The clinic's own fax cover sheet has a blank for the specialist's fax number, which Scribe has no field for. That blank is listed first as "still blank" and the page says "Not ready to approve". Sam types the number. It is now marked "typed by a person", with Sam's name.

## 8:45. The clinician's yes

Sam cannot approve. Dr. Vale opens each letter, reads it, ticks the box and approves. Now the download button appears.

## 8:50. Out the door, by Sam's hand

Sam downloads the Word files and sends them as the clinic always has. Each download is in the audit trail with Sam's name. Scribe sends nothing by itself.

## What changed for Sam

The retyping is gone, and so is the question "where did this number come from": every value on the letter points at the record or at the clinician's signed words.

## Not yet

A board that tracks each referral and authorization after it is sent, deadlines and reminders, payer PDF forms, appeal letters. Those are the June and July 2027 months of `ROADMAP.md`.
