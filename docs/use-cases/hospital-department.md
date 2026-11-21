# Use case: a hospital outpatient department

> Every organisation, person, patient and visit in this walk-through is made up. It describes what the software in this repository does today; anything not built yet is marked "not yet". The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.

**The setting.** Northgate Community Hospital runs one Scribe installation on its own servers for several outpatient departments and for two affiliated clinics. Each is set up as its own organisation inside Scribe.

## Why one installation is safe to share

Each organisation's rows are fenced by a rule in the database itself, not only by application code. A request works as a database role that cannot bypass the rules, scoped to one organisation for the length of one transaction.

- Dr. Alex Imani at Northgate sees Northgate's visits. Typing the address of a Harbor Street visit returns "That visit was not found."
- A mistake in application code returns nothing, not another organisation's data.
- There is no setting that turns the wall off. `tests/wall.test.ts` fails if a new table is added without a rule.

## What the department gets

| Need | What Scribe does today |
|---|---|
| Notes in the department's format | Nine formats come with Scribe, five of them for specialties, and an admin can build the department's own under Formats |
| Every statement traceable | Each line carries the transcript words it came from, checked by code |
| Clear responsibility | Only a clinician signs a note or approves a document; enforced in the database |
| Paperwork without retyping | Referral letters, prior-authorization letters and patient summaries filled into the hospital's own Word templates |
| Review after the fact | An audit trail of every view, signature, approval and download that the application cannot rewrite |
| Data stays inside | Self-hosted; with a model and a transcriber on the hospital's network nothing leaves, and every page says so |

## A day in the asthma clinic

Dr. Imani sees Riley Sutter for an asthma check. The transcript goes in, the Progress note format is drafted, each line traced. Dr. Imani signs. The department's coordinator fills the visit summary for the patient; Dr. Imani approves it; the coordinator prints the Word file.

## What the hospital's own teams must do

- **Security and privacy:** review the deployment against the hospital's own policies. `SECURITY.md` lists what the software does and what it does not (no single sign-on yet, no second factor yet, no encryption at rest inside the app).
- **Clinical leadership:** decide which note formats and templates are allowed, and review output before wide use. No clinician has reviewed Scribe's output yet.
- **Integration:** there is no connection to a record system yet. Export is a Word file handled by a person. Standards-based export is on the roadmap.

## Not yet

Single sign-on, departments inside one organisation, FHIR export, launch from inside a record system, retention rules. See `ROADMAP.md`, months May and September 2027.
