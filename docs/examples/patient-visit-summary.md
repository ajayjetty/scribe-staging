# Example: visit summary for the patient

> Everything on this page is made up for the demo: the organisation, the people, the patient and the visit. It was produced by the stand-in, which is not a model. The clinician reviews and signs every note and approves every document.

Made from the signed note of a made-up diabetes and blood pressure follow up. In stand-in mode the summary lines are the note's own lines. With a real model they are rewritten in plain words, and each rewritten sentence must point at words of the signed note or the blank is marked and blocks approval.

## The document

```text
Harbor Street Family Clinic (demo)

100 Example Street, Sampletown

555-0100

Your visit summary

For: Morgan Delacroix (demo)

Visit date: 2026-11-20    Seen by: Dr. Robin Vale, MD

What your clinician recorded and what happens next

Type 2 diabetes well controlled, as stated by the clinician.

High blood pressure above goal today, as stated by the clinician.

Increase lisinopril to 20 mg once a day.

Continue metformin unchanged. Continue walking.

Check blood pressure at home a few times a week and write the numbers down.

Kidney function blood test before the next visit.

Follow up in three months.

Your medications as listed at this visit

metformin, 1000 mg, oral, twice a day

lisinopril, current 10 mg, new 20 mg, oral, once a day

Follow up

Follow up in three months

This summary was prepared from the note your clinician signed. If anything here is unclear or looks wrong, call us at 555-0100.
```

## Every blank and where its value came from

All 10 blanks found in this template are filled, each with its source. A blank written another way would not have been found, so read the document before you approve it.

| Blank | Value | Source | Where from |
|---|---|---|---|
| `[Clinic Name]` | Harbor Street Family Clinic (demo) | record | `orgs.name` |
| `[Clinic Address]` | 100 Example Street, Sampletown | record | `orgs.address` |
| `[Clinic Phone]` | 555-0100 | record | `orgs.phone` |
| `[Patient Name]` | Morgan Delacroix (demo) | record | `patients.given_name, family_name` |
| `[Visit Date]` | 2026-11-20 | record | `visits.visit_date` |
| `[Clinician Name]` | Dr. Robin Vale | record | `users.name` |
| `[Clinician Credentials]` | MD | record | `users.credentials` |
| `[Plain Summary]` | Type 2 diabetes well controlled, as stated by the clinician.<br>High blood pressure above goal today, as stated by the clinician.<br>Increase lisinopril to 20 mg once a day.<br>Continue metformin unchanged. Continue walking.<br>Check blood pressure at home a few times a week and write the numbers down.<br>Kidney function blood test before the next visit.<br>Follow up in three months. | note | Type 2 diabetes well controlled, as stated by the clinician. \| High blood pressure above goal today, as stated by the clinician. \| Increase lisinopril to 20 mg once a day. \| Continue metformin unchanged. Continue walking. \| Check blood pressure at home a few times a week and write the numbers down. \| Kidney function blood test before the next visit. \| Follow up in three months. |
| `[Medications]` | metformin, 1000 mg, oral, twice a day<br>lisinopril, current 10 mg, new 20 mg, oral, once a day | note | metformin 1000 milligrams twice a day \| lisinopril 10 milligrams once a day \| increase the lisinopril to 20 milligrams once a day |
| `[Follow Up]` | Follow up in three months | note | I will see you again in three months. |

Status: approved, by Dr. Robin Vale. Only an approved document can be downloaded.
