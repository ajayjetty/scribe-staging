# Hand test

Five cases, about 15 minutes, on made-up demo data. Each step says exactly what you should see. Every expected result below was checked against a fresh demo on 2026-11-27 at commit `5db29a9`. Dates on screen will be the day you run it.

If anything differs from what is written, stop and note the case number, the step, and what you saw.

## Start (1 minute)

You need Node 22 or newer. In the repository folder, run these two commands. The first installs; the second starts Scribe on port 3480 with a brand-new demo database, so earlier runs do not matter. Change the number in `hand-test-1` each time you run the test.

```bash
npm ci
```

```bash
PORT=3480 DATA_DIR=./data/hand-test-1 npm run demo
```

Open http://localhost:3480. The demo password for every sign-in is `demo-scribe-only`, and the sign-in page shows it too.

## Case 1. It says what it is (1 minute)

1. Sign in as `clinician@harbor.demo`.
2. **Expect** at the top of every page: "The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device. Demo data is made up."
3. **Expect** below it: "Drafting with: **stand-in (not a model)**. Transcripts stay on this server." and "Transcribing recordings with: **stand-in (not speech recognition)**. Recordings stay on this server. Nothing leaves this server."
4. **Expect** the Visits list to show three visits for Dr. Robin Vale, each with "not drafted". The first is **Morgan Delacroix (demo)**, "Diabetes and blood pressure follow up".

## Case 2. Draft, check every source, sign (5 minutes)

1. Open the visit **Morgan Delacroix (demo), Diabetes and blood pressure follow up**. Keep its address (it ends in a number, for example `/visits/3`): case 4 uses it.
2. In the format list choose **SOAP**, then press **Draft the note**.
3. **Expect** the message: "Draft ready. Every line was found in the transcript. Review it before signing."
4. Click any line of the note. **Expect** the words it came from to light up in the transcript on the left.
5. Under **Medications**, **expect** exactly: "lisinopril, current 10 mg, new 20 mg, oral, once a day". Under it, **expect** "New dose, in the words said: increase the lisinopril to 20 milligrams once a day", and the tag "from the transcript" with "lisinopril 10 milligrams once a day".
6. Under **Vital signs**, **expect** "Blood pressure: 142/88 mmHg", "Heart rate: 72 bpm" and "Weight: 198 lb", each with "from the transcript" and the words said.
7. Press **Sign note as Dr. Robin Vale** without ticking the box. **Expect** the browser to stop you: the box is required.
8. Tick "I have read this note and it is accurate." and press **Sign note as Dr. Robin Vale**. **Expect** the message "Note signed." and no more edit buttons on the note.

## Case 3. Paperwork, refused when incomplete, then Word (5 minutes)

1. On the same visit, **expect**: "This note calls for: Lab requisition (the clinician said: "I am ordering a kidney function blood test before your next visit.") ; Visit summary for the patient (every signed visit)."
2. In the document list choose **Referral letter** and press **Fill this document**. **Expect** "Filled 16 blanks. 2 still blank. Not ready to approve." The two blanks are "Referred to (specialty)" and "Reason for referral": this visit has no referral, and Scribe leaves them blank instead of guessing.
3. Press **Back to the visit**. Choose **Lab requisition** and press **Fill this document**. **Expect** "All 15 blanks found in this template are filled, each with its source."
4. Tick the box and press **Approve as Dr. Robin Vale**. **Expect** "Document approved. It can now be downloaded."
5. Press **Download Word file**. **Expect** a file named `lab-requisition-` followed by a number and `.docx`.
6. Open it in Microsoft Word. **Expect** it to open with no repair message, and these lines in this order:
   - "Harbor Street Family Clinic (demo)", "100 Example Street, Sampletown", "555-0100"
   - "Lab requisition"
   - "Patient: Morgan Delacroix (demo)", "Date of birth: 1962-01-05", "Record number: HS-0003"
   - "Insurer: Sample Mutual", "Member ID: SM-000113"
   - "Ordered at the visit of" today's date "by Dr. Robin Vale, MD"
   - Under "Tests ordered": "Kidney function blood test before the next visit"
   - Under "Current medications": "metformin, 1000 mg, oral, twice a day" and "lisinopril, current 10 mg, new 20 mg, oral, once a day"
   - "Note signed on" today's date

## Case 4. Roles and the wall between organisations (2 minutes)

1. Press **Sign out**. Sign in as `staff@harbor.demo` and open the same visit. **Expect** no "Sign note" button, and on the lab requisition from case 3 no "Approve" button.
2. Sign out. Sign in as `clinician@northgate.demo`, which belongs to another organisation. Paste the visit address you kept in case 2. **Expect** a page headed "Could not do that" with the message "That visit was not found." Morgan Delacroix must not appear in this person's Visits or Patients list.

## Case 5. The audit trail (2 minutes)

1. Sign out. Sign in as `admin@harbor.demo` and open **Audit trail**.
2. **Expect** rows for Dr. Robin Vale with the actions "draft note", "sign note", "create document", "approve document" and "export document", and rows "view visit" and "view document".
3. **Expect** the line: "Rows are added and read; the app cannot change or remove them."

## When you finish

Stop the server with Ctrl+C. The folder `data/hand-test-1` holds only made-up data and is not tracked by git.

Record the result in `STATUS.md` under "Owner list for V1": the date, the commit (`git log --oneline -1`), and pass or the case and step that failed.
