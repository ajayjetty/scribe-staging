# Why every line of a clinical note should show its source

**DRAFT. Not published. For the owner to edit. All examples are made up.**

An AI scribe listens to a visit and writes the note. The sentence it writes can be fluent, plausible and wrong: a finding nobody mentioned, a dose that was never said. In most writing that is an annoyance. In a clinical note it becomes part of someone's record.

The usual answer is "the clinician reviews it". That is the right answer, and Scribe requires it: the clinician reviews and signs every note. But review has a cost. A clinician reading a finished note has to hold the whole visit in their head and check each sentence against memory. The better the prose reads, the easier it is to skim.

So we asked a narrower question. Can the software make the review cheaper, without pretending to do the review?

## The rule

In Scribe, the model is not allowed to hand back a line on its own. Each line of the note must come with the exact words of the transcript it was taken from.

Then code, not the model, looks for those words in the transcript.

- If they are there, the line is kept with their position. Click the line and those words light up in the transcript beside it.
- If they are not there, the line is marked "not found in the transcript", shown in red, and the note cannot be signed until the clinician edits or removes it. The database refuses the signature too, so this does not depend on a button being greyed out.

The check is deliberately dumb. It ignores letter case, line breaks and curly quotes, and nothing else. It never accepts "close enough".

## What it looks like

A made-up visit: a patient with a sore knee. The clinician says, "It is tender along the inner joint line." The note line reads:

> Tender along the inner joint line.
> *from the transcript: "It is tender along the inner joint line."*

Now suppose the model adds a line that sounds reasonable:

> Strep throat confirmed.
> *not found in the transcript. The model gave these words as its source, and they are not in the transcript: "The strep test came back positive."*

The clinician did not have to notice that line among thirteen good ones. It was put in front of them, and signing was blocked.

## What the check does not prove

It proves that a line points at words that were really said. It does not prove the line is a fair reading of those words. "Patient denies chest pain" could point at a sentence where the patient said the opposite, and the words would still be found.

That judgement belongs to the clinician, which is why the clinician signs. The check does not replace the review. It makes sure the review starts from evidence instead of from trust, and it catches the worst failure, the invented fact, by machine.

## When the clinician edits

If the clinician rewrites a line, it stops being the model's and becomes theirs. It is marked "clinician", with their name and the time, and the transcript words it used to point at are kept beside it for history. Nobody later has to wonder who wrote what.

## The same rule after the note

The paperwork that follows a visit has the same problem in a different shape: a letter with a wrong member id or an invented justification. So every blank on a Scribe letter carries its source as well: a field on file, named by table and column; a line of the signed note, quoted; or a person who typed it, named. A value with no source blocks approval.

## Why this matters for open source

A hosted scribe asks you to trust how it works. An open one can show you. The check described here is about forty lines in `server/provenance.ts`, and the tests that hold it in place feed the code a made-up model answer with an invented line and assert that it gets caught.

Scribe gives no medical advice, makes no diagnosis and is not a medical device. It writes down what was said, shows where each line came from, and waits for a clinician's signature.
