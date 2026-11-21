# For startups

Scribe is a finished flow you can build a company on: a visit goes in, a note is drafted with a source on every line, a clinician signs, and the paperwork is filled and approved. It is MIT licensed. You can sell what you build, hosted or installed, and you owe nothing.

## Why start here instead of from a blank page

| You would otherwise build | It is already here, with tests |
|---|---|
| Sign-in, roles, sessions | `server/auth.ts` |
| Keeping customers apart | A database wall with no off switch: `server/wall.ts`, `tests/wall.test.ts` |
| An audit trail | `server/audit.ts` |
| Checking a model's output | Every line's source words are looked for in the transcript: `server/provenance.ts` |
| An approval step that holds | A closed list of actions that need a person's yes, enforced again in the database |
| Filling a customer's own forms | Word templates with a source per blank: `server/paperwork.ts`, `server/engine/docx.ts` |
| A demo with no key | A stand-in model and a stand-in transcriber |
| Tests that run anywhere | `npm test`: no key, no network, no database server |

## Products people could build on it

- A scribe for one specialty: physical therapy, behavioural health, dentistry, veterinary practice. Change the note format and the letters.
- A referral and prior-authorization desk for practices that already have a scribe: use the paperwork half only.
- A documentation tool for a profession outside medicine that also signs what it writes: social work, home inspections, legal intake. The pattern is the same: transcript in, sourced draft, a professional's signature, forms filled.
- A hosted service for clinics that do not want to run a server.

## What you must bring yourself

- Your own model and transcriber, and your agreements with whoever provides them.
- Your own review by people qualified in your field. No clinician has reviewed Scribe's output yet.
- Your own compliance work. This repository makes no claim of any compliance or certification, and cannot make one for you.
- Licensed code sets where needed. CPT is not included.

## Start

Read `docs/use-cases/builder.md`, then `DESIGN.md`, then `CONTRIBUTING.md`. The first hour is `npm install`, `npm run demo`, `npm test`.
