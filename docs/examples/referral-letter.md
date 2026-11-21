# Example: referral letter

> Everything on this page is made up for the demo: the organisation, the people, the patient and the visit. It was produced by the stand-in, which is not a model. The clinician reviews and signs every note and approves every document.

Made from the signed note of a made-up knee visit, in which the clinician said they would refer the patient to orthopedics. Filled by code from typed fields and the signed note, with no model call.

## The document

```text
Harbor Street Family Clinic (demo)

100 Example Street, Sampletown

555-0100

Referral

To: Orthopedics

Patient: Casey Brook (demo)    Date of birth: 1971-09-30    Record number: HS-0002

Insurer: Example Health Plan    Member ID: EX-000112

Date of visit: 2026-11-20

Reason for referral

Evaluation of the right knee

History

Right knee pain for about six weeks after twisting it stepping off a ladder.

Pain on the inside of the knee. Catching. Gave way on the stairs twice last week.

Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either.

Swelling by the evening most days.

Exam findings

Small amount of swelling in the right knee.

Tender along the inner joint line.

Bending limited to about 110 degrees. Twisting test brings on pain with a click.

Blood pressure 126/80.

Assessment

Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus.

Current medications

naproxen, 500 mg, oral, twice a day

Thank you for seeing this patient.

Sincerely,

Dr. Robin Vale, MD

Note signed on 2026-11-20
```

## Every blank and where its value came from

All 18 blanks found in this template are filled, each with its source. A blank written another way would not have been found, so read the document before you approve it.

| Blank | Value | Source | Where from |
|---|---|---|---|
| `[Clinic Name]` | Harbor Street Family Clinic (demo) | record | `orgs.name` |
| `[Clinic Address]` | 100 Example Street, Sampletown | record | `orgs.address` |
| `[Clinic Phone]` | 555-0100 | record | `orgs.phone` |
| `[Referred To]` | Orthopedics | note | I am also going to refer you to orthopedics for an evaluation of the knee. |
| `[Patient Name]` | Casey Brook (demo) | record | `patients.given_name, family_name` |
| `[Date of Birth]` | 1971-09-30 | record | `patients.date_of_birth` |
| `[Record Number]` | HS-0002 | record | `patients.record_number` |
| `[Insurer]` | Example Health Plan | record | `patients.insurer_name` |
| `[Member ID]` | EX-000112 | record | `patients.member_id` |
| `[Visit Date]` | 2026-11-20 | record | `visits.visit_date` |
| `[Reason for Referral]` | Evaluation of the right knee | note | I am also going to refer you to orthopedics for an evaluation of the knee. |
| `[History]` | Right knee pain for about six weeks after twisting it stepping off a ladder.<br>Pain on the inside of the knee. Catching. Gave way on the stairs twice last week.<br>Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either.<br>Swelling by the evening most days. | note | Right knee pain for about six weeks after twisting it stepping off a ladder. \| Pain on the inside of the knee. Catching. Gave way on the stairs twice last week. \| Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either. \| Swelling by the evening most days. |
| `[Exam Findings]` | Small amount of swelling in the right knee.<br>Tender along the inner joint line.<br>Bending limited to about 110 degrees. Twisting test brings on pain with a click.<br>Blood pressure 126/80. | note | Small amount of swelling in the right knee. \| Tender along the inner joint line. \| Bending limited to about 110 degrees. Twisting test brings on pain with a click. \| Blood pressure 126/80. |
| `[Assessment]` | Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus. | note | Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus. |
| `[Medications]` | naproxen, 500 mg, oral, twice a day | note | naproxen 500 milligrams twice a day |
| `[Clinician Name]` | Dr. Robin Vale | record | `users.name` |
| `[Clinician Credentials]` | MD | record | `users.credentials` |
| `[Date Signed]` | 2026-11-20 | record | `notes.signed_at` |

Status: approved, by Dr. Robin Vale. Only an approved document can be downloaded.
