# Draft launch post: an open-source AI scribe where every line shows its source

**DRAFT. Not published. Written for the owner to edit in his own words. Nothing here should go out without his yes. Everything stated below is true of the repository on the day this was drafted; re-check before publishing.**

---

I am opening the code for Scribe, an AI scribe for healthcare that you run on your own servers. It is free and MIT licensed.

It does two jobs. It drafts the clinical note from a visit, and after the clinician signs, it fills the paperwork that follows: the referral letter, the prior-authorization letter, the summary for the patient, and a list of suggested billing codes.

I want to be exact about what it is, because this is healthcare.

**The clinician reviews and signs every note.** Nothing is final and nothing can be downloaded until a clinician says yes. Scribe gives no medical advice and makes no diagnosis. It is not a medical device. I make no claim that it meets HIPAA or any other standard: it is software you host, and compliance is the job of whoever deploys it. All the demo data is made up.

## The idea I care about most: show the source

A model can write a sentence that sounds right and was never said. In a clinical note that is the whole risk.

So in Scribe, every line of the note carries the exact words of the transcript it came from. The model has to hand those words back with each line, and then code, not the model, looks for them in the transcript. If they are not there, the line is marked "not found in the transcript" and the note cannot be signed until the clinician edits or removes that line. You click a line and its words light up in the transcript beside it.

The same rule runs through the paperwork. Every blank on a letter shows where its value came from: a field on file, a line of the signed note, or a person who typed it. A value with no source blocks approval.

## A yes that the database enforces

Signing is not a button that sets a flag. Once a note is signed, the database itself refuses any change to it. A correction is a new version that gets signed again, and any letter made from the old version is marked out of date and can no longer be downloaded.

## Yours to run, yours to build on

- It runs on your servers. With a model on your own network, nothing leaves the building, and every page says which model is in use.
- One installation can serve several organisations with a wall between them in the database that has no off switch.
- There is an audit trail of who viewed, signed, approved and downloaded what, which the application cannot rewrite.
- Letters are filled into your own Word files, so your letterhead stays yours.
- The demo and all the tests run with no model key, using a stand-in. One command starts it.

If you are building a product for a specialty, or for any profession that signs what it writes, the note formats and record kinds live in one file and the letter fields in another.

## What it does not do yet

I would rather you hear this from me. It does not record live in the room yet: you upload a recording or a transcript. It does not connect to a record system yet. No clinician has reviewed its output yet. The Docker setup is written but I have not been able to run it on my own machine. The full list is in `KNOWN_ISSUES.md`, and the plan to close each gap, month by month, is in `ROADMAP.md`.

## Try it

```bash
npm install
```

```bash
npm run demo
```

Then follow `MANUAL_TEST.md`. It takes about fifteen minutes and everything you see is made up.

If you are a clinician and you try it, tell me what it got wrong. That is the review this project needs most.

---

*Notes for the owner before publishing: add the repository link; add a sentence in your own words about why you built this; confirm the "not yet" list is still current; decide whether to name the paid products it compares to (the sourced comparison is in `docs/STATE-OF-THE-ART.md`).*
