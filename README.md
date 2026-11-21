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

## What it does

1. **Takes a visit.** Type or paste the transcript, upload a text, Word or PDF file, or upload a recording of the visit, which a transcriber you choose turns into a transcript.
2. **Drafts the note** in the format you pick: SOAP, History and Physical, DAP, Progress note, five specialty formats, or a format your organisation builds for itself. Every line shows the exact words of the transcript it came from. Click a line and the words light up in the transcript.
3. **Checks its own draft.** Code looks for each line's source words in the transcript. A line whose words are not there is marked "not found in the transcript" and the note cannot be signed until a clinician edits or removes it.
4. **Waits for the clinician.** The clinician edits, adds, removes, and signs. A signed note cannot be changed. A correction is a new version that is signed again.
5. **Fills the paperwork** from the signed note into your own Word templates and PDF forms. Every blank shows where its value came from: a field on file, the signed note, or a person who typed it.
6. **Waits again.** A clinician approves each document. Only an approved document can be downloaded. Scribe sends nothing anywhere by itself.
7. **Suggests billing codes** as suggestions, each with the words of the signed note it came from. A person accepts or rejects each one.

What the software does to protect the data:

- **Self-hosted.** The app and its database run on your servers.
- **A wall between organisations.** Every table has a row rule in the database. One organisation cannot read or write another's rows, even if application code makes a mistake. There is no switch to turn it off, and a test checks it.
- **An audit trail.** Who signed in, viewed, drafted, edited, signed, approved and exported what, and when. The role the app works as can add and read rows and cannot change or remove them (the database owner's login can, so keep that login to yourself).
- **A yes that is enforced.** Signing and approval are checked in the application and again by the database itself.

## Try the demo

The demo loads two made-up organisations with made-up people, patients and visits. It needs no model key: a stand-in replays recorded drafts for the demo visits.

Without Docker (Node 22 or newer; uses a small database inside the app process). This is the path the builders ran, from a fresh clone:

```bash
npm install
```

```bash
npm run demo
```

With Docker (app plus PostgreSQL). This path is run on every push by the checks in `.github/workflows/checks.yml`: `docker compose up`, then a sign-in on the made-up demo data. The builders' own laptop cannot run Docker, so it has not been run by hand there.

```bash
docker compose up
```

Then open http://localhost:3000 and sign in. The sign-in page lists the demo sign-ins and their shared demo password.

| Sign in as | To see |
|---|---|
| `clinician@harbor.demo` | Draft, edit and sign a note. Approve documents. |
| `staff@harbor.demo` | Prepare paperwork from a signed note. Cannot sign or approve. |
| `admin@harbor.demo` | Templates, people, the audit trail. |
| `clinician@northgate.demo` | A second organisation that cannot see the first. |

A walk through by hand, step by step, is in `MANUAL_TEST.md`.

![Reviewing a drafted note: each line shows the transcript words it came from. Demo data, made up.](docs/note-review.jpg)

## Use your own model

There is one place for the model key: the `.env` file. Copy `.env.example` to `.env` and set:

| Setting | Meaning |
|---|---|
| `MODEL_PROVIDER=standin` | The default. No key, no network. Not a model: it replays answers recorded for the made-up demo visits and refuses any other text in plain words. It never reads your words to guess a note. |
| `MODEL_PROVIDER=anthropic` | Your own Anthropic key in `MODEL_API_KEY`. |
| `MODEL_PROVIDER=openai-compatible` | Any server that speaks the OpenAI chat API. Set `MODEL_BASE_URL` and `MODEL_NAME`. This includes a model running in your own building. |

Recordings work the same way, with `TRANSCRIBE_PROVIDER`: the default stand-in is not speech recognition and only knows the made-up demo recordings; `openai-compatible` sends the recording to any server with the OpenAI audio transcription API, including a Whisper server on your own network. A recording is dropped once its transcript is saved unless you set `KEEP_RECORDINGS=1`. No real transcription server has been run by the builders yet.

Neither real provider has been run by the builders yet: both are tested only against made-up answers, and no draft from a real model has been measured or reviewed.

With a hosted model, each transcript is sent to that vendor. With the stand-in or a model on your own network, nothing leaves the server. The app shows which is in use at the top of every page. Whether you may send patient data to a vendor, and under what agreement, is your decision and your responsibility.

## Set up for real use

1. Copy `.env.example` to `.env`. Set `DEMO_MODE=0`. Set `SESSION_SECRET` to a long random value (the server will not start for real use without one). Set a strong `POSTGRES_PASSWORD`. Set your model.
2. Start it: `docker compose up -d`.
3. Create your organisation and first admin:

```bash
docker compose exec -e ADMIN_PASSWORD='a long password' app npm run create-admin -- "Your organisation" admin@example.org "Admin Name"
```

4. Put the app behind your own https reverse proxy and set `TRUST_PROXY=1`. The compose file publishes the app on this machine only (`127.0.0.1`).
5. Sign in as the admin, add your clinicians and staff under People, and upload your own Word templates under Templates.
6. Read `SECURITY.md` and `KNOWN_ISSUES.md`. Back up the database volume.

Your own templates: any Word (.docx) file with each blank written in square brackets, like `[Patient Name]`, or a fillable PDF form such as a payer's own, whose text fields become the blanks. Your letterhead and layout are kept. Blanks with standard names are mapped for you; an admin confirms or changes which field fills each blank.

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

## How it works

Node 22, TypeScript, Express, PostgreSQL with row level security, and server-rendered pages. See `DESIGN.md` for the data model and for which pieces were reused from the OpenJetty engine.

| Path | What is there |
|---|---|
| `migrations/001_init.sql` | The schema, the wall, and the guards that keep a signed note and an approved document fixed |
| `server/app.ts`, `server/routes/` | What every request passes through, and the routes, one file per area |
| `server/wall.ts` | How each request is tied to one organisation |
| `ARCHITECTURE.md` | One page: where a request enters, where data is stored, where the model is called |
| `UPGRADING.md`, `CHANGELOG.md` | How an upgrade works and what changed |
| `VERSIONS.md` | The four versions, what each lets a user do, and the gate each must pass |
| `server/kinds.ts` | The typed record contracts and the note formats |
| `server/model/` | The stand-in, the Anthropic and OpenAI-compatible providers, the prompts |
| `server/provenance.ts` | The check that a line's source words are really in the transcript |
| `server/people.ts` | Organisations, sign-ins and their settings |
| `server/visits.ts` | Patients and visits |
| `server/notes.ts` | Draft, edit, sign, correct |
| `server/paperwork.ts` | Templates, filling, approval, export |
| `server/approvals.ts` | The closed list of actions that need a person's yes |
| `server/engine/` | Files copied from the OpenJetty engine: Word form filling, file reading, sign-in limits |
| `server/demo/` | The made-up demo data |

## Tests

```bash
npm test
```

The tests need no model key, no network and no database server. To run the same tests on a real PostgreSQL server, each test file in its own throwaway database:

```bash
TEST_DATABASE_URL=postgres://user@localhost:5432/postgres npm run test:postgres
```

They cover the wall between organisations, signing and approval (in the app and in the database), the source of every line and blank, and the wording rules.

## Measuring a model

```bash
npm run eval
```

Drafts 40 made-up visits with the model in `.env` and prints how many lines could not be found in the transcript, how many stated facts were missed, and how many were made up. It needs a real model: the stand-in has no recordings for these visits and refuses them. No model has been measured yet.

## Where it is going

[VERSIONS.md](VERSIONS.md) is the order of work: four versions, each with a gate it must pass before the next begins. [ROADMAP.md](ROADMAP.md) is the twelve month plan, [TASKS.md](TASKS.md) the 200 tasks behind it, [docs/STATE-OF-THE-ART.md](docs/STATE-OF-THE-ART.md) the sourced research and gap list, [STATUS.md](STATUS.md) what is done and the evidence for each finished task, and [QUALITY-AUDIT.md](QUALITY-AUDIT.md) what a careful reviewer would object to, fixed and still open.

## Licence

MIT. See `LICENSE`.
