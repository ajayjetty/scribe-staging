# Scribe

A free, open-source AI scribe for healthcare. It drafts the clinical note from a visit, the clinician reviews, edits and signs it, and then it fills the paperwork that follows: referral letters, prior-authorization letters, visit summaries for the patient, and suggested billing codes.

It runs on your own servers. MIT licensed.

> **Read this first**
>
> - The clinician reviews and signs every note. Nothing is final, and nothing can be downloaded, until a clinician says yes.
> - Scribe gives no medical advice and makes no diagnosis. It writes down what was said in the visit.
> - Scribe is not a medical device.
> - Scribe makes no claim of HIPAA compliance or of any other compliance or certification. What the software does is stated plainly below. Compliance is the responsibility of the organisation that deploys it.
> - All demo data is made up. No real patient data is in this repo.
> - This is early software. It has been checked against the project's quality standard and holds only its first level (private build): see `QUALITY-AUDIT.md` and `quality/EVIDENCE.md`. Read `KNOWN_ISSUES.md` before you rely on it.

**Contents:** [Quickstart](#quickstart) · [What it does](#what-it-does) · [Who it is for](#who-it-is-for) · [Configuration](#configuration) · [Set up for real use](#set-up-for-real-use) · [Architecture](#architecture) · [Clinical safety limits](#clinical-safety-limits) · [Limits and known issues](#limits-and-known-issues) · [Tests and measurement](#tests-and-measurement) · [Roadmap](#roadmap) · [Contributing](#contributing)

![A drafted note on made-up data. On the left, the transcript. On the right, each medicine and vital with the words it came from, including a dose change shown as current 10 mg, new 20 mg.](docs/dose-change-review.jpg)

## Quickstart

You need Node 22 or newer. No model key, no database server and no Docker. Clone this repository, go into its folder, then:

```bash
npm ci
```

```bash
npm run demo
```

Open http://localhost:3000. The sign-in page lists the made-up demo sign-ins and their shared password.

| Sign in as | To see |
|---|---|
| `clinician@harbor.demo` | Draft, edit and sign a note. Approve documents. |
| `staff@harbor.demo` | Prepare paperwork from a signed note. Cannot sign or approve. |
| `admin@harbor.demo` | Templates, people, the audit trail. |
| `clinician@northgate.demo` | A second organisation that cannot see the first. |

Open a visit, choose **Draft the note**, read each line against its source, tick the box and sign. Then fill a letter from the signed note and approve it. `MANUAL_TEST.md` walks through every step.

The demo drafts with a stand-in that replays recorded answers for the made-up visits. It is not a model and refuses any other text. To draft from your own text, [set a model](#configuration).

**How this was checked:** on 2026-11-24, from a clean clone at commit `8fd0116` on Node 22.20: `npm ci`, `npm run demo`, a sign-in, and all 221 tests.

With Docker instead (the app plus PostgreSQL):

```bash
docker compose up
```

This path was run on a hosted machine until 2026-11-29. Those hosted checks are now off, the builders' laptop cannot run Docker, and nobody has run it by hand.

## What it does

1. **Takes a visit.** Type or paste the transcript, upload a text, Word or PDF file, or upload a recording of the visit, which a transcriber you choose turns into a transcript.
2. **Drafts the note** in the format you pick: SOAP, History and Physical, DAP, Progress note, five specialty formats, or a format your organisation builds for itself. Every line shows the exact words of the transcript it came from. Click a line and the words light up in the transcript.
3. **Checks its own draft.** Code looks for each line's source words in the transcript. A line whose words are not there is marked "not found in the transcript" and the note cannot be signed until a clinician edits or removes it.
4. **Waits for the clinician.** The clinician edits, adds, removes, and signs. A signed note cannot be changed. A correction is a new version that is signed again.
5. **Fills the paperwork** from the signed note into your own Word templates and PDF forms. Every blank shows where its value came from: a field on file, the signed note, or a person who typed it.
6. **Waits again.** A clinician approves each document. Only an approved document can be downloaded. Scribe sends nothing anywhere by itself.
7. **Suggests billing codes** as suggestions, each with the words of the signed note it came from. A person accepts or rejects each one.
8. **Turns a meeting into tasks.** Paste the notes or the transcript of a huddle, a phone call or a staff meeting, and pick the patients it was about. Scribe drafts tasks, follow-ups and patient record updates (a new phone number, insurer or member id), each with the exact words it came from. Nothing changes and nothing is sent until a clinician or staff member accepts each one; a record update shows the old and new value and goes into the audit trail.

What the software does to protect the data:

- **Self-hosted.** The app and its database run on your servers.
- **A wall between organisations.** Every table has a row rule in the database. One organisation cannot read or write another's rows, even if application code makes a mistake. There is no switch to turn it off, and a test checks it.
- **An audit trail.** Who signed in, viewed, drafted, edited, signed, approved and exported what, and when. The role the app works as can add and read rows and cannot change or remove them (the database owner's login can, so keep that login to yourself).
- **A yes that is enforced.** Signing and approval are checked in the application and again by the database itself.

## Who it is for

**Clinics.** One server in the office. Clinicians get a drafted note to review in place of a blank page, and the front desk gets referral and prior-authorization letters already filled from the signed note, in the clinic's own letterhead.

**Hospitals and health systems.** Several organisations or departments on one installation with a database wall between them, an audit trail for every view and signature, and the option to keep every transcript on your own network with a local model.

**Builders.** A working base to build a product on: typed records with one contract per kind, a stand-in model so tests and demos need no key, an approval pattern enforced in the database, and form filling into the customer's own Word files.

Walk-throughs with real output from the made-up demo data: [a family clinic](docs/use-cases/clinic.md), [a hospital outpatient department](docs/use-cases/hospital-department.md), [a builder](docs/use-cases/builder.md), and the administrative angle, [a referral coordinator's morning](docs/use-cases/referral-coordinator.md). One example of each document is in [docs/examples](docs/examples/).

### For startups

- Start from a finished flow: draft, review, sign, paperwork, approval, export.
- Change the note formats and record kinds in one file (`server/kinds.ts`) and the letter fields in another (`server/paperwork.ts`).
- Tests run with no key and no database server, so continuous integration is one command.
- MIT: build a commercial product on it, hosted or not.
- More: [docs/for-startups.md](docs/for-startups.md).

### For enterprises

- Self-hosted, with no call home.
- The wall between organisations is a database rule, tested, with no off switch.
- The audit trail cannot be rewritten by the application's own database role.
- The model is your choice, including one inside your network.
- Read the code. The wall (`server/wall.ts`) and the approval rules (`server/approvals.ts`) are each one short file.
- More, including what is not there yet: [docs/for-enterprises.md](docs/for-enterprises.md).

## Configuration

Copy `.env.example` to `.env`. Every setting is listed there and marked required or optional, and a build check keeps that file, the code and the compose file in step.

| Setting | What it does | Default |
|---|---|---|
| `MODEL_PROVIDER` | `standin`, `anthropic`, or `openai-compatible` (any server with the OpenAI chat API, including one on your network) | `standin` |
| `MODEL_API_KEY`, `MODEL_NAME`, `MODEL_BASE_URL` | Your model's key, name and address | empty |
| `MODEL_PRICE_IN_PER_MTOK`, `MODEL_PRICE_OUT_PER_MTOK` | What you pay, used only to record each call's cost | empty: cost unknown |
| `MODEL_TIMEOUT_SECONDS` | How long a model request may take | 300 |
| `TRANSCRIBE_PROVIDER` | `standin`, or `openai-compatible` (any server with the OpenAI audio transcription API) | `standin` |
| `TRANSCRIBE_BASE_URL`, `TRANSCRIBE_MODEL`, `TRANSCRIBE_API_KEY` | Your transcription server | empty |
| `TRANSCRIBE_TIMEOUT_SECONDS` | How long one recording may take | 600 |
| `KEEP_RECORDINGS` | 1 keeps every recording, whatever an organisation's own rule says | 0 |
| `DEMO_MODE` | 1 loads made-up data and shows the demo sign-ins. Use 0 for real use | 1 in `.env.example` and the compose file |
| `SESSION_SECRET` | Signs sessions. Required for real use, at least 32 characters | empty |
| `TRUST_PROXY` | 1 behind an https reverse proxy | 0 |
| `PORT`, `DATABASE_URL`, `DATA_DIR` | Where it listens and where its data lives | 3000, in-process database in `./data/pg` |

With a hosted model, each transcript is sent to that vendor. With the stand-in or a model on your own network, nothing leaves the server. The app shows which is in use at the top of every page. Whether you may send patient data to a vendor, and under what agreement, is your decision and your responsibility.

## Set up for real use

1. Copy `.env.example` to `.env`. If you tried the Docker demo, remove its data first with `docker compose down -v`: PostgreSQL keeps the password a volume was made with. Set `DEMO_MODE=0`. Set `SESSION_SECRET` to a long random value (the server will not start for real use without one). Set a strong `POSTGRES_PASSWORD`. Set your model.
2. Start it: `docker compose up -d`.
3. Create your organisation and first admin:

```bash
docker compose exec -e ADMIN_PASSWORD='a long password' app npm run create-admin -- "Your organisation" admin@example.org "Admin Name"
```

4. Put the app behind your own https reverse proxy and set `TRUST_PROXY=1`. The compose file publishes the app on this machine only (`127.0.0.1`).
5. Sign in as the admin, add your clinicians and staff under People, and upload your own Word templates under Templates.
6. Read `SECURITY.md` and `KNOWN_ISSUES.md`. Back up the database volume.

Your own templates: any Word (.docx) file with each blank written in square brackets, like `[Patient Name]`, or a fillable PDF form such as a payer's own, whose text fields become the blanks. Your letterhead and layout are kept. Blanks with standard names are mapped for you; an admin confirms or changes which field fills each blank.

## Architecture

One Node process renders HTML on the server, and one PostgreSQL database holds everything. There is no client build, queue or second service. A model and a transcription server are optional.

```mermaid
flowchart LR
  B[Browser] --> R[Routes]
  R --> M[One module per table]
  M --> W[Wall: one organisation per transaction]
  W --> P[(PostgreSQL with row rules)]
  R --> L[Logged model call]
  L --> A[Model you choose]
  A --> C[Code checks every answer against the transcript]
  C --> M
```

Built with Node 22, TypeScript, Express, PostgreSQL row level security and server-rendered pages. [ARCHITECTURE.md](ARCHITECTURE.md) is the one-page map of where a request enters, where data is stored and where the model is called. [DESIGN.md](DESIGN.md) has the data model and the reasons.

## Clinical safety limits

Scribe is a documentation tool. **Do not use it with real patients yet:** no clinician has reviewed its output, and it has not passed the project's own public-release checks.

| What Scribe does | What that does not mean |
|---|---|
| Checks that each line's quoted words are in the transcript | That the line is a fair reading of them. Only the clinician can judge that |
| Checks that each figure in digits is in that line's own source words | That a number was heard correctly. A transcription error passes through as if it were said |
| Keeps a dose change as a typed current dose and new dose | That the dose is right. Scribe never judges a dose, an interaction or a treatment |
| Blocks signing while a line is untraced | That a signed note is correct. The signing clinician is responsible for it |
| Suggests billing codes from a short starter list | That a code is valid or billable. A person checks every code |
| Drafts tasks and record updates from a meeting, each with its words | That nothing was missed, or that a value was heard right. A person accepts each one |
| Writes down what was said | Anything about what was not said. It can miss a fact, so read the transcript too |

**What has been measured.** Claude Opus 5.5 ran every model flow on 40 scripted, made-up visits on 2026-11-27: drafting made up 0 vitals or medicines and missed 0.0% of stated facts; all 8 "must not happen" cases held; all 146 plain-language sentences were backed by the note; no code suggestion was dropped by the app's rules. Details: `eval/results/opus-5-5-broad-2026-11-27.md`, cost and time in `PERFORMANCE.md`. These visits are short and simple, so this is a floor, not proof of quality on real conversations.

**What has not.** Real conversations. Any local or OpenAI-compatible model. Any real transcription server. Any review by a clinician.

## Limits and known issues

[KNOWN_ISSUES.md](KNOWN_ISSUES.md) lists every one, with how often it happens and what to do. The ones most likely to matter first:

| Limit | Today |
|---|---|
| Live capture | A visit can be recorded in the browser and uploaded when saved. There is no live transcription, and speakers are not separated by Scribe |
| Record systems | No connection to any health record system. Export is a Word file a person handles |
| Sending | Scribe does not fax, email or submit anything, on purpose |
| Sign-in | No second factor, no single sign-on, and a forgotten password needs an admin |
| Data at rest | The app does not encrypt the database. Use disk or volume encryption |
| Retention | No tool to remove a patient's data on request |
| Languages | English only |
| Scale | Sign-in limits are per process. Run one app process |

Where the project stands against its quality standard, check by check: [QUALITY-AUDIT.md](QUALITY-AUDIT.md) and `quality/EVIDENCE.md`. Every README claim is tied to its proof in `quality/CLAIMS.md`.

## Tests and measurement

```bash
npm test
```

The tests need no model key, no network and no database server. To run the same tests on a real PostgreSQL server, each test file in its own throwaway database:

```bash
TEST_DATABASE_URL=postgres://user@localhost:5432/postgres npm run test:postgres
```

Everything checked before a commit, including formatting, types and the build checks:

```bash
npm run verify
```

To measure your own model on the made-up evaluation (this calls your model and costs money):

```bash
npm run eval
```

What "working" means is written down in [eval/README.md](eval/README.md). Every measured result, with its rule and verdict, is in [METRICS.md](METRICS.md); cost and time are in [PERFORMANCE.md](PERFORMANCE.md). Current count: 266 tests pass (2026-12-04). Version history: [CHANGELOG.md](CHANGELOG.md).

## Roadmap

Scribe moves one version at a time, and each must pass a written gate before the next begins. [VERSIONS.md](VERSIONS.md) has the four versions and where each stands. [ROADMAP.md](ROADMAP.md) is the twelve month plan, and every date in it is a target. [STATUS.md](STATUS.md) is what is done, with the evidence.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). **Never post real patient data** in an issue, a pull request, a screenshot or a log. Report security problems privately as [SECURITY.md](SECURITY.md) describes. Changes are listed in [CHANGELOG.md](CHANGELOG.md), and upgrades in [UPGRADING.md](UPGRADING.md).

## Licence

MIT. See [LICENSE](LICENSE). Third-party packages and their licences are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
