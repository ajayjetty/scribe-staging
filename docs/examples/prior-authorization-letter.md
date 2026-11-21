# Example: prior-authorization letter

> Everything on this page is made up for the demo: the organisation, the people, the patient and the visit. It was produced by the stand-in, which is not a model. The clinician reviews and signs every note and approves every document.

Made from the same signed note. The clinician said an MRI would need prior authorization from the insurer; that sentence is where the requested service comes from.

## The document

```text
Harbor Street Family Clinic (demo)

100 Example Street, Sampletown

555-0100

Request for prior authorization

To: Example Health Plan

Patient: Casey Brook (demo)    Date of birth: 1971-09-30    Member ID: EX-000112

Date of visit: 2026-11-20

Service requested

MRI of the right knee without contrast

Clinical summary from the signed visit note

Right knee pain for about six weeks after twisting it stepping off a ladder.

Pain on the inside of the knee. Catching. Gave way on the stairs twice last week.

Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either.

Swelling by the evening most days.

Small amount of swelling in the right knee.

Tender along the inner joint line.

Bending limited to about 110 degrees. Twisting test brings on pain with a click.

Blood pressure 126/80.

Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus.

Plan

MRI of the right knee without contrast. Prior authorization needed from the insurer.

Referral to orthopedics for evaluation of the knee.

Continue naproxen with food. Avoid squatting and twisting.

Follow up in two weeks, after the MRI.

Please contact our office at 555-0100 with any questions.

Sincerely,

Dr. Robin Vale, MD

Note signed on 2026-11-20
```

## Every blank and where its value came from

All 14 blanks found in this template are filled, each with its source. A blank written another way would not have been found, so read the document before you approve it.

| Blank | Value | Source | Where from |
|---|---|---|---|
| `[Clinic Name]` | Harbor Street Family Clinic (demo) | record | `orgs.name` |
| `[Clinic Address]` | 100 Example Street, Sampletown | record | `orgs.address` |
| `[Clinic Phone]` | 555-0100 | record | `orgs.phone` |
| `[Insurer]` | Example Health Plan | record | `patients.insurer_name` |
| `[Patient Name]` | Casey Brook (demo) | record | `patients.given_name, family_name` |
| `[Date of Birth]` | 1971-09-30 | record | `patients.date_of_birth` |
| `[Member ID]` | EX-000112 | record | `patients.member_id` |
| `[Visit Date]` | 2026-11-20 | record | `visits.visit_date` |
| `[Service Requested]` | MRI of the right knee without contrast | note | I would like to order an MRI of the right knee without contrast. Your insurer will need a prior authorization for that |
| `[Clinical Summary]` | Right knee pain for about six weeks after twisting it stepping off a ladder.<br>Pain on the inside of the knee. Catching. Gave way on the stairs twice last week.<br>Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either.<br>Swelling by the evening most days.<br>Small amount of swelling in the right knee.<br>Tender along the inner joint line.<br>Bending limited to about 110 degrees. Twisting test brings on pain with a click.<br>Blood pressure 126/80.<br>Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus. | note | Right knee pain for about six weeks after twisting it stepping off a ladder. \| Pain on the inside of the knee. Catching. Gave way on the stairs twice last week. \| Completed four weeks of physical therapy. Taking naproxen 500 mg twice a day. Little benefit from either. \| Swelling by the evening most days. \| Small amount of swelling in the right knee. \| Tender along the inner joint line. \| Bending limited to about 110 degrees. Twisting test brings on pain with a click. \| Blood pressure 126/80. \| Right knee pain with mechanical symptoms. Clinician is concerned about a tear of the medial meniscus. |
| `[Plan]` | MRI of the right knee without contrast. Prior authorization needed from the insurer.<br>Referral to orthopedics for evaluation of the knee.<br>Continue naproxen with food. Avoid squatting and twisting.<br>Follow up in two weeks, after the MRI. | note | MRI of the right knee without contrast. Prior authorization needed from the insurer. \| Referral to orthopedics for evaluation of the knee. \| Continue naproxen with food. Avoid squatting and twisting. \| Follow up in two weeks, after the MRI. |
| `[Clinician Name]` | Dr. Robin Vale | record | `users.name` |
| `[Clinician Credentials]` | MD | record | `users.credentials` |
| `[Date Signed]` | 2026-11-20 | record | `notes.signed_at` |

Status: approved, by Dr. Robin Vale. Only an approved document can be downloaded.
