# Manual test

A walk through the whole product by hand. Everything you will see is made up.

Tick each box as you go. If a step does not behave as written, that is a bug: note the step number.

## A. Start it

Pick one.

**With Docker** (run on every push by the automatic checks; not yet run by hand, see `KNOWN_ISSUES.md`):

```bash
docker compose up
```

**Without Docker:**

```bash
npm install
```

```bash
npm run demo
```

- [ ] A1. The log ends with `Scribe is running at http://localhost:3000`.
- [ ] A2. The log says `stand-in (not a model). Nothing leaves this server.`
- [ ] A3. Open http://localhost:3000. You are sent to the sign-in page. It lists the demo sign-ins and one demo password.

## B. The clinician drafts and signs

Sign in as `clinician@harbor.demo` with the demo password.

- [ ] B1. Every page shows the line "The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device. Demo data is made up."
- [ ] B2. The Visits page lists three visits, each "not drafted".
- [ ] B3. Open "Right knee pain". The transcript is on the left. Choose SOAP and press "Draft the note".
- [ ] B4. A draft appears with Subjective, Objective, Assessment and Plan. Under every line is "from the transcript" and the words it came from.
- [ ] B5. Click the source words under a line. The same words light up in the transcript.
- [ ] B6. Under "Typed facts" there is a medication (naproxen, 500 mg), a blood pressure (126/80), a problem and four plan items.
- [ ] B7. Change the text of one line and press "Save edit". The line is now marked "clinician", with your name and the time.
- [ ] B8. Add a line under Plan. It is marked "clinician".
- [ ] B9. Press "Sign note" without ticking the box. The browser stops you.
- [ ] B10. Tick the box and sign. The note shows "signed", your name and the time. The edit boxes are gone.

## C. The paperwork

Still on the knee visit.

- [ ] C1. A "Paperwork from this signed note" card has appeared. Choose "Prior-authorization letter" and press "Fill this document".
- [ ] C2. The page lists every blank with its value and its source. Patient name says "record on file". "Service needing authorization" says "signed note" and quotes the clinician's words about the MRI.
- [ ] C3. The preview on the right reads as a finished letter with no square brackets left.
- [ ] C4. Open the address `/documents/1/download` in the browser (use the number in the page address). You get "A clinician has not approved this document yet."
- [ ] C5. Go back. Tick the box and approve. A "Download Word file" button appears.
- [ ] C6. Download and open the file in Word or another editor. It matches the preview.
- [ ] C7. Back on the visit, press "Suggest codes from the note". One suggestion appears (M25.561, pain in right knee) with the words of the note it came from. Accept it. It shows "accepted" and your name.

## D. Staff cannot sign or approve

Sign out. Sign in as `staff@harbor.demo`.

- [ ] D1. Open "Sore throat". There is no "Draft the note" button. The page says a clinician drafts and signs the note.
- [ ] D2. Open the knee visit. Fill a "Referral letter". The letter is addressed to Orthopedics.
- [ ] D3. There is no approve box. The page says a clinician must approve this document before it can be downloaded.

## E. A correction makes old paperwork out of date

Sign in as the clinician again. Open the knee visit.

- [ ] E1. Press "Make a correction (new version)". Version 2 opens as a draft, a copy of version 1.
- [ ] E2. Add a line and sign version 2.
- [ ] E3. Under "Versions", open version 1. It shows "replaced", and its documents show "out of date".
- [ ] E4. Open the prior-authorization letter you approved earlier. It says it is out of date and has no download button.

## F. Your own text needs a model

- [ ] F1. Press "New visit". Pick any patient. Paste this as the transcript and save:

```text
Clinician: What brings you in?
Patient: I have had a headache every afternoon for two weeks.
Clinician: Your blood pressure is 118 over 76. I think this is a tension headache. Let us follow up in two weeks.
```

- [ ] F2. Open the new visit and press "Draft the note". With the stand-in you get "The stand-in is not a model. It can only replay what was recorded for the made-up demo visits..." and no note is made. That is correct: the stand-in never reads your words to guess a note.
- [ ] F3. (With a real model only.) The note is drafted. If any line is marked "not found in the transcript", the Sign button is disabled until you edit or remove that line.
- [ ] F3b. Open "Which speaker is the clinician" under the transcript, choose "Clinician" and save. (With a real model and a draft, a list "Said by the clinician and not used in the note" then appears.)

## F2. A recording

- [ ] F4. As the clinician, press "New visit". Under the file box, download the demo recording "kneePain". It is a one second tone, not speech.
- [ ] F5. Pick a patient, leave the transcript box empty, choose that file and save. You land on a new visit with the knee transcript and the message "Recording transcribed."
- [ ] F6. The top of the page says which transcriber is in use and that recordings stay on this server.
- [ ] F7. Upload any other audio file. You get "The stand-in transcriber cannot hear." and no visit is made.

## G. The wall between organisations

- [ ] G1. Note the number in the address of the knee visit, for example `/visits/2`.
- [ ] G2. Sign out. Sign in as `clinician@northgate.demo`.
- [ ] G3. The Visits page shows one visit, for a different patient. None of the first organisation's patients appear.
- [ ] G4. Type the address from G1 into the browser. You get "That visit was not found."

## H. The admin and the audit trail

Sign in as `admin@harbor.demo`.

- [ ] H1. Open "Audit trail". It lists sign-ins, views, the draft, the edits, the signature, the approval and the export, each with a name and a time. Nothing from the other organisation appears.
- [ ] H2. Open "Templates". Eight templates are listed. Open one: each blank is mapped to a field.
- [ ] H3. In Word, make a file that says `Patient: [Patient Name]` and `Fax to: [Fax Number]`. Upload it as a new template. `[Patient Name]` is mapped for you; `[Fax Number]` says "filled by hand".
- [ ] H4. As staff, fill that template on a signed note. The fax blank is listed first as "still blank" and the headline says "Not ready to approve". Type a number and save: it now says "typed by a person".
- [ ] H5. As admin, open "People" and add a person with a password of at least 10 characters. Sign in as them in a private window. Remove them: their next page load sends them to the sign-in page.

## I. The automatic tests

```bash
npm test
```

- [ ] I1. Every test passes. No key and no network are needed.

## J. With your own model (optional)

- [ ] J1. Stop the app. Copy `.env.example` to `.env`, set `MODEL_PROVIDER` and the key or address, and start again.
- [ ] J2. The top of every page now names your model and says whether transcripts leave the server.
- [ ] J3. Draft the F1 transcript again. Read every line against the transcript before you trust it.

## Stop it

Press Ctrl+C in the terminal, or `docker compose down`. The no-Docker demo keeps its data in `./data`; delete that folder to start fresh.
