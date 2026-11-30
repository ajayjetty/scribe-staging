# Fill the form you already have

**DRAFT. Not published. For the owner to edit. Every patient, clinic and visit mentioned is made up.**

Every clinic has its own letterhead, its own referral letter and at least one form that was last changed ten years ago. Software usually asks you to give those up and use its templates. Scribe works the other way round: you upload the file you already use, and Scribe fills it.

## What you upload

- **A Word file with blanks in brackets,** like `[Patient Name]`. Common names are mapped for you.
- **A Word file with lines to write on,** like `Name: ______`. Each line becomes a blank named after the words before it, and you can call it something else.
- **A payer's fillable PDF.** Its own text fields are the blanks.

Your letterhead is left alone. If there is a marked blank in it, that blank is filled, and nothing else there is touched. We have a test that compares the header before and after, byte for byte.

## What fills it

Only three things can fill a blank: a field on file, the signed note, or a person who typed it. Beside every blank the page says which one, and shows the words it came from.

A blank with nothing to fill it stays blank. It is listed first, and the document cannot be approved until a person types it. A referral letter for a visit with no referral does not get an invented specialist. It gets two empty blanks and "Not ready to approve".

## Parts that come and go

A letter often has a paragraph that only sometimes applies. In the file you write `[[clause:referral]]` before it and `[[/clause]]` after. It stays only when the signed note has a referral. That is a typed plan item the clinician signed, not a guess from the wording.

While building this we found that taking a paragraph out could remove an identical one elsewhere in the file. It is fixed, with a test. We mention it because form filling is exactly where small mistakes hide.

## Before it leaves

A clinician approves each document. An organisation can ask for a second clinician on the kinds it chooses, and the second one can never be the same person: the database refuses it. Filling a document again keeps the old one, marked replaced.

Scribe does not send anything. The file leaves in a person's hands.

## What it does not do

- Tick boxes and choices in a PDF are left for a person.
- A blank that is only empty space, with no brackets and no line, is not found.
- It does not check that a document says the right thing. It checks that each value has a source. The person approving reads it.

Scribe is not a medical device, gives no medical advice and makes no diagnosis. The clinician reviews and signs every note. The template examples are in `docs/templates/README.md`.
