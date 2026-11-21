# Scribe: design

Scribe is a free, open-source (MIT) AI scribe for healthcare. It drafts the clinical note from a visit, the clinician reviews, edits and signs it, and then it fills the paperwork that follows from the signed note. It runs on the organisation's own servers.

## Safety wording (holds everywhere in this repo and in the app)

- The clinician reviews and signs every note. Nothing is final and nothing can be exported until a clinician says yes.
- Scribe gives no medical advice and makes no diagnosis. It writes down what was said in the visit.
- Scribe is not a medical device.
- Scribe makes no claim of HIPAA compliance or of any other compliance or certification. What the software does: it is self-hosted, it keeps a wall between organisations in the database, and it keeps an audit trail of who viewed, signed, approved and exported what. Compliance is the responsibility of the organisation that deploys it.
- All demo data is made up. No real patient data ever enters this repo.
- Billing codes are suggestions only. A person who is qualified to code decides.

## Users

| User | What they do here |
|---|---|
| Clinician | Starts a visit, pastes or types the transcript, reviews the drafted note, edits it, signs it. Approves each document made from the note. |
| Staff (front desk, referrals, billing) | Prepares referral letters, prior-authorization letters and patient summaries from a signed note. Cannot sign a note or approve a document. |
| Admin | Adds people, loads the organisation's own Word templates, reads the audit trail. |
| Builder | Takes the repo, sets a model key in one place, changes templates and note formats, ships their own product. |

## The flow

1. **Visit in.** A typed or pasted transcript, a text, Word or PDF file, or an uploaded recording that a pluggable transcriber turns into a transcript (`server/transcribe/`). After that step a recorded visit follows the same flow.
2. **Draft.** The model drafts the note in the format the clinician picks: nine come with Scribe (SOAP, History and Physical, DAP, Progress note and five specialty formats), and an admin can add the organisation's own. A note keeps its own copy of a custom format's definition. Every line carries the exact words of the transcript it came from. Code checks that those words really are in the transcript. A line whose words cannot be found is marked "not found in the transcript" and listed first.
3. **Review and sign.** The clinician edits any line (an edited line is marked as the clinician's own), removes lines, adds lines. Signing is refused while any line is still marked "not found". A signed note cannot be changed: the database refuses the write. A correction is a new version that is signed again.
4. **Paperwork.** From the signed note only: referral letter, prior-authorization letter, visit summary for the patient, suggested billing codes. Letters are Word templates with blanks; code fills each blank from a typed field with no model call where a field exists. Each filled blank is stored as a row with its value and its source.
5. **Approve and export.** A clinician approves each document. Only an approved document can be downloaded. If the note is corrected later, documents made from the older version are marked out of date and cannot be approved or exported. Scribe itself sends nothing anywhere: export is a file the organisation handles.

## Where every value comes from

A line of the note has one of four sources:

| Source | Meaning |
|---|---|
| `transcript` | The exact words, with their position in the transcript. |
| `record` | A typed field already on file. |
| `clinician` | Typed or edited by a signed-in clinician, with who and when. |
| `untraced` | The model wrote it and the words could not be found. Always marked, and blocks signing. |

A blank of a document has one of four sources:

| Source | Meaning |
|---|---|
| `record` | A typed field on file (patient, visit, organisation, clinician), named by table and column. |
| `note` | Lines or typed facts of the signed note, shown with their words. |
| `clinician` | Typed by a signed-in person, with who and when. |
| `untraced` | A rewritten sentence that the signed note does not back. Blocks approval. |

## Data model (typed fields, not loose text)

Each kind of record is one contract in `server/kinds.ts`: its table, its fields and each field's type. Form checks are generated from the contract, and a test fails if a contract and its table differ. A value that was not said is stored as empty, never guessed.

| Table | Typed fields |
|---|---|
| `orgs` | name, address, phone |
| `users` | org, email, name, credentials, role (admin, clinician, staff), password hash |
| `patients` | record number, given name, family name, date of birth (date), sex (choice), phone, insurer name, member id |
| `visits` | patient, clinician, visit date (date), visit type (choice), reason, transcript, how the transcript arrived (typed, file, audio) |
| `notes` | visit, format (choice), version (integer), status (draft, signed, replaced), who drafted (model name), signed by, signed at, hash of the signed content |
| `note_items` | note, section (choice), position, text, source (choice), source start and end (integers), source words, edited by, edited at |
| `medications` | note, name, dose value (number), dose unit (choice), route (choice), frequency, the words as said, source position |
| `vitals` | note, kind (choice), value (number), second value (number), unit (choice), the words as said, source position |
| `problems` | note, description, the words as said, source position |
| `plan_items` | note, kind (referral, prior authorization, follow up, test, medication change, instruction, other), description, target, the words as said, source position |
| `code_suggestions` | note, code system, code, description, the note item and the words it came from, state (suggested, accepted, rejected), decided by |
| `form_templates` | name, kind (choice), the Word file, the map from each blank to a field |
| `documents` | note, note version, template, kind, status (draft, approved, out of date), approved by, approved at, hash |
| `document_fields` | document, blank, label, value, source (choice), source reference, source words |
| `recordings` | visit, file name, type, the bytes, which transcriber. Kept only when the server is set to keep recordings. |
| `audit_events` | who, what (choice), which record, when, from which address. The role the app works as can add and read rows, never change or remove them. |

Every table above except `orgs` carries an `org_id` and a row rule on it; `orgs` has a row rule on its own id.

## Reused from the existing engine

Copied as files, with no git history, from the OpenJetty engine (`origin/main`, commit `29c09d7`). Internal comments and anything about the engine's own customers were removed; the code is unchanged unless stated. See `server/engine/README.md` for the list per file.

| Piece | Engine file | Here |
|---|---|---|
| Word form filling (find blanks, fill, keep the organisation's own layout) | `server/templates/docx.ts` | `server/engine/docx.ts`, code as is |
| Filled-blanks report (each blank, value, source, problems first) | `server/templates/verify.ts` | `server/engine/verify.ts`, wording adapted to clinical use |
| Reading tracked changes in a Word file | `server/redline.ts` | `server/engine/redline.ts`, code as is |
| Reading text out of PDF, Word and text files | `server/documents.ts` | `server/engine/readFile.ts`, cut down to these three kinds |
| Limit on wrong passwords | `server/_core/loginLimit.ts` | `server/engine/loginLimit.ts`, code as is |
| Session cookie settings | `server/_core/cookies.ts` | `server/engine/cookies.ts`, code as is |
| The wall: a role that cannot bypass row rules, set inside each transaction | `server/tenant.ts`, `server/tenantPolicies.ts` | `server/wall.ts`: the same method, rewritten small. Here it has no off switch. |
| Approval before anything leaves: a closed list of actions that need a yes, and a check that the thing approved is still current | `shared/approvals.ts`, `shared/bands.ts`, `server/heldSteps.ts` | `server/approvals.ts`: the same pattern for four actions (sign note, approve document, export document, export note) |
| Typed storage: one contract per kind, real typed columns, "not stated" instead of a guess, the words as said kept beside the value | `server/entities/defineEntity.ts`, `facts.ts` | `server/kinds.ts`: the same pattern, without the chat-tool generation |

Not taken: the chat loop, the real estate module, channels, the web client. The engine has no stand-in model and no local storage; both are built new here.

## Stack

Node 22, TypeScript, Express, PostgreSQL with row level security, server-rendered pages (no client build). One compose file: the app and the database. Tests and the no-Docker demo run on an in-process Postgres (PGlite), so they need no database server and no key.

## The model

One place for the key: the `.env` file (`MODEL_PROVIDER`, `MODEL_API_KEY`, `MODEL_NAME`, `MODEL_BASE_URL`).

- `standin` (default): no key, no network. It replays recorded answers for the demo visits and refuses anything else in plain words: code never reads the words of a transcript to decide what they mean. It is not a model and says so on screen.
- `anthropic`: the builder's own key.
- `openai-compatible`: any server that speaks that API, including a model running inside the organisation's own building.

With a hosted model, the transcript is sent to that vendor. With the stand-in or a local model, nothing leaves the server. The app says which is in use.

## What "best" means against the paid scribes

Read from each vendor's own public home page on 2026-11-20. Only what the page states; "not stated" means the page does not say it.

| Product | Outputs the page states | Open source or self-hosted | Price on the site |
|---|---|---|---|
| Abridge | notes, coding, orders, patient summaries | not stated | no |
| Microsoft Dragon Copilot | notes, coding suggestions, referral letters, after-visit summaries | not stated | no |
| Suki | notes, patient instructions, orders, coding | not stated | no |
| Nabla | structured notes, E/M and ICD-10 coding suggestions | not stated | no |
| Freed | notes, ICD-10 and CPT coding suggestions, patient instructions and letters | not stated | yes |
| Heidi | notes, referrals and letters, patient recap, insurer forms | not stated | yes |
| DeepScribe | documentation, automated coding | not stated | no |
| Ambience Healthcare | notes, orders, instructions, coding classifications | not stated | no |

All eight capture the conversation as it happens. Scribe takes an uploaded recording or a transcript and does not record live yet; that is the clear gap today. The full comparison and gap list are in `docs/STATE-OF-THE-ART.md`.

Where Scribe aims to be best:

1. **Open and free.** MIT, the whole app, no paid tier needed to run it.
2. **Stays in the building.** Self-hosted, and can run with a local model so the transcript never leaves.
3. **Shows its working.** Every line of the note and every blank of every letter shows the words or the field it came from. Words the model wrote that are not in the transcript are caught by code, not by trust.
4. **A yes that means something.** Signing and approval are enforced in the database, not only on the screen.
5. **The organisation's own forms.** Letters are filled into the organisation's own Word files, keeping their letterhead.
6. **A base to build on.** Typed records, one contract per kind, a stand-in model so tests and demos need no key.
