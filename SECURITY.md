# Security

## What this software is and is not

- The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis, and is not a medical device.
- Scribe makes no claim of HIPAA compliance or of any other compliance or certification. Compliance is the responsibility of the organisation that deploys it: your hosting, your access rules, your agreements with any model vendor, your backups, your policies.
- All demo data is made up. Never add real patient data to this repo, to an issue, to a pull request or to a test.

## What the software does

| Control | How | Where |
|---|---|---|
| Self-hosted | The app and database run on your servers. The app makes no outside call unless you configure a hosted model. | `docker-compose.yml`, `server/model/` |
| Wall between organisations | PostgreSQL row level security, forced, on every table that holds an organisation's data. Each request runs as a role that cannot bypass the rules, scoped to one organisation inside its own transaction. No off switch. | `migrations/001_init.sql`, `server/wall.ts`, `tests/wall.test.ts` |
| Audit trail | Sign-in, views, drafts, edits, signatures, approvals and exports, with who, when and from which address. The app's working role may add and read rows, not change or remove them. | `server/audit.ts` |
| Signed means fixed | Database triggers refuse any change to a signed note or an approved document, and refuse signing a note that still has an untraced line. | `migrations/001_init.sql` |
| Sign-in | Passwords hashed with bcrypt. Session in a signed, HttpOnly, SameSite cookie that lasts 12 hours. A token on every form. A limit on wrong passwords. | `server/auth.ts`, `server/engine/loginLimit.ts` |
| Roles | Clinician, staff, admin. Only a clinician signs a note or approves a document. | `server/approvals.ts` |
| Model output is not trusted | Every line a model returns is checked against the transcript by code. | `server/provenance.ts` |

## What you must do when you deploy it

- Set `DEMO_MODE=0`. Demo mode publishes its sign-ins on the sign-in page. When the server starts with demo mode off, any account that still has the published demo password is locked; make real accounts with `npm run create-admin`.
- Read `QUALITY-AUDIT.md`: it lists what is still weak, worst first.
- Serve it over https from your own reverse proxy and set `TRUST_PROXY=1`. Do not expose port 3000 directly.
- Set a strong `POSTGRES_PASSWORD` before the database volume is first made; PostgreSQL ignores a new value for an existing volume. Do not publish the database port.
- Encrypt the disk or volume that holds the database, and back it up.
- Decide whether transcripts may go to a hosted model. If not, use a model on your own network. The top of every page says which is in use.
- Keep `.env` out of version control. The model key lives only there.
- Read `KNOWN_ISSUES.md`: there is no second sign-in factor, no password reset, and no encryption at rest in the app.

## Supported versions

Nothing has been released. Fixes go to the main branch.

## Reporting a problem

Please do not open a public issue for a security problem. Use GitHub's private "Report a vulnerability" on this repository, or write to hello@openjetty.ai. Say what you found, how to reproduce it, and what it exposes. Never include real patient data in a report.
