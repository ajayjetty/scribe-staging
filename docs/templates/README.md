# Template library

Made-up examples to copy. Paste one into Word, add your letterhead, save it as .docx, and upload it under **Templates**. Every example on this page is built into a Word file and uploaded by a test (`tests/templatelibrary.test.ts`), so each one works as written.

## How a blank is written

| In your file | What Scribe does |
|---|---|
| `[Patient Name]` | Fills it. Names on the list below are mapped for you; you can map any other name yourself |
| `Name: ______` | Three or more underscores become a blank named after the words before it |
| `[[clause:referral]]` ... `[[/clause]]` | Keeps what is between only when the note has a plan item of that kind: referral, prior_authorization, follow_up, test, medication_change, instruction or other |
| `[[row:medication]]` or `[[row:problem]]` in a table row | Repeats that row once per entry. In a medication row use `[Name]`, `[Dose]`, `[New Dose]`, `[Route]`, `[Frequency]`; in a problem row `[Problem]`. A value nobody stated reads "not stated"; with no entries the row reads "None stated" |

A blank nobody fills stays on the page, is listed, and blocks approval until a person types it. Scribe never guesses one. Blanks in a header or footer are found too, and nothing else in your letterhead is touched.

## Names mapped for you

Clinic: `[Clinic Name]`, `[Clinic Address]`, `[Clinic Phone]`. Patient: `[Patient Name]`, `[Date of Birth]`, `[Record Number]`, `[Insurer]`, `[Member ID]`. Visit: `[Visit Date]`, `[Reason for Visit]`. Note: `[History]`, `[Exam Findings]`, `[Assessment]`, `[Medications]`, `[Vitals]`. Plan: `[Referred To]`, `[Reason for Referral]`, `[Follow Up]`, `[Instructions]`, `[Tests Ordered]`. Recipient: `[Recipient Name]`, `[Recipient Specialty]`, `[Recipient Address]`, `[Recipient Phone]`, `[Recipient Fax]`. Signature: `[Clinician Name]`, `[Clinician Credentials]`, `[Date Signed]`, `[Date Written]`.

## Letter to a specialist

```template
[Clinic Name]
[Clinic Address] [Clinic Phone]
[Date Written]
[Recipient Name], [Recipient Specialty]
[Recipient Address]
Re: [Patient Name], born [Date of Birth], record [Record Number]
I saw this patient on [Visit Date].
History: [History]
Findings: [Exam Findings]
Assessment: [Assessment]
[[clause:referral]]
I am referring them to [Referred To]. Reason: [Reason for Referral]
[[/clause]]
[[clause:medication_change]]
Medicines after this visit: [Medications]
[[/clause]]
[Clinician Name], [Clinician Credentials]
Note signed on [Date Signed]
```

## Visit letter with only what the note holds

```template
[Clinic Name]
Dear [Patient Name],
You were seen on [Visit Date].
[[clause:test]]
Tests ordered: [Tests Ordered]
[[/clause]]
[[clause:instruction]]
What the clinician asked you to do: [Instructions]
[[/clause]]
[[clause:follow_up]]
Follow up: [Follow Up]
[[/clause]]
[Clinician Name], [Clinician Credentials]
```

## An old form, with lines to write on

```template
Patient name: ____________
Date of birth: ____________
Insurer: ____________ Member number: ____________
Seen on: ____________
Clinician: ____________
Room (for the front desk): ____________
```

Upload it as it is, then say what fills each blank. "Room" is left for a person.
