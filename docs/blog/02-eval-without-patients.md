# Measuring an AI scribe without a single real patient

**DRAFT. Not published. For the owner to edit. Every visit mentioned is made up.**

Anyone can say their scribe is accurate. The honest question is: measured how, on what, and can I run it myself?

Most answers to that need real recordings of real visits, which you cannot share, which means nobody outside can check the number. We wanted a measurement that anyone can run in a minute, with nothing private in it.

## The set

Scribe ships an evaluation set of 40 made-up visits: five each of eight ordinary kinds, from a sore throat to a yearly check. Each is a short scripted conversation with numbers and words swapped in, and each comes with the facts a good note must carry: the vitals that were said aloud, the medicines and doses, the kinds of plan items, and the clinician's own words for the assessment.

Nothing in it is, or is based on, a real visit. That is the point: it can sit in a public repository.

## Three numbers

```bash
npm run eval
```

For whatever model is configured, this drafts all 40 visits and reports:

1. **Not found in the transcript.** Lines and facts whose source words are not in the transcript. In the app these get marked in red and block the clinician's signature.
2. **Missed.** Stated vitals, medicines, plan items and the assessment that the draft does not carry.
3. **Made up.** Drafted vitals or medicines whose number or name appears nowhere in the transcript.

The scoring is forty-odd lines of code with tests of its own. One test hands it a draft with an invented temperature and an invented medicine and checks that both are counted.

## What the stand-in will not do

Scribe has a stand-in that lets the demo run with no model at all. It replays answers that were recorded for a handful of made-up demo visits, and that is all it does. Give it one of the 40 evaluation visits and it refuses: it has nothing recorded for it, and code in Scribe never reads the words of a transcript to decide what they mean. That job belongs to a model.

So the evaluation has no number yet. We would rather print none than print one that came from keyword rules dressed up as a baseline.

## What this does not tell you

A lot. The visits are scripted and tidy. Real conversations wander, overlap and trail off. A good score here is a floor, not proof of quality on real visits, and no clinician has reviewed this output yet. We say so in the results file itself.

What it does give you is a number you can reproduce, compare across models, and watch over time, without asking anyone to trust us.

## What comes next

The first runs with real models, hosted and local, published with the model's name beside each number. A review round by clinicians on the same 40 visits, using a written protocol (`docs/clinician-review.md`). And an audio version of the set, read aloud by volunteers or synthetic voices, to measure transcription the same way.

Scribe gives no medical advice, makes no diagnosis and is not a medical device. The clinician reviews and signs every note.
