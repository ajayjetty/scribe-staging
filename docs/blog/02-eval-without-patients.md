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

## The baseline is deliberately bad

Scribe has a stand-in that lets the demo run with no model at all. It is not a model: for a visit it does not recognise, it sorts the transcript's own sentences into sections by a few simple rules.

On the 40 visits the stand-in scores zero lines not found in the transcript and zero made-up facts, because it can only repeat what was said. It also misses about four in ten of the stated facts, because simple rules cannot read a dose out of a sentence.

That is a useful floor. A real model has to keep the first two numbers at zero and bring the third down. If it brings "missed" down by inventing things, the other two numbers show it.

## What this does not tell you

A lot. The visits are scripted and tidy. Real conversations wander, overlap and trail off. A good score here is a floor, not proof of quality on real visits, and no clinician has reviewed this output yet. We say so in the results file itself.

What it does give you is a number you can reproduce, compare across models, and watch over time, without asking anyone to trust us.

## What comes next

Runs with real models, hosted and local, published with the model's name beside each number. A review round by clinicians on the same 40 visits, using a written protocol (`docs/clinician-review.md`). And an audio version of the set, read aloud by volunteers or synthetic voices, to measure transcription the same way.

Scribe gives no medical advice, makes no diagnosis and is not a medical device. The clinician reviews and signs every note.
