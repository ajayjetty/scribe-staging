# Contributing

Thank you for helping. A few rules keep this project safe to use in healthcare.

## Rules that are never broken

1. **No real patient data, ever.** Not in code, tests, issues, pull requests, screenshots or logs. Every example is made up and says so.
2. **The clinician signs.** No change may make a note final, or let a document leave, without a clinician's yes. The list of actions that need a yes is in `server/approvals.ts` and is closed on purpose. Each one is also enforced where it is used and, for signing and approval, again in the database; a change needs a test that shows the new rule holding.
3. **The wall stays on.** Every new table that holds an organisation's data needs an `org_id`, a row rule, and an entry in `tests/wall.test.ts`. That test fails if you forget.
4. **Every value has a source.** A line of a note or a blank of a document must say where it came from. Model output is checked by code, never trusted.
5. **Typed fields.** A new kind of record is a contract in `server/kinds.ts` with a real typed column per field. No loose JSON for clinical facts.
6. **Wording.** No medical advice, no diagnosis, no claim that this is a medical device, no claim of any compliance or certification, no invented numbers. `tests/wording.test.ts` checks some of this.
7. **One file writes each table.** `quality/write-paths.json` names it. Routes, seeds and scripts call a function there; they do not write SQL that inserts, updates or deletes. A new table needs an owner on that list. `npm run check:writes` fails otherwise.
8. **The app calls the model in one way.** Every call goes through `logged` in `server/modelCalls.ts`, which records it. `npm run check:model` fails otherwise.
9. **No unused code.** `npm run check:unused` fails on a file, export or dependency that nothing uses.
10. **A new path removes the old one in the same change.** Add the old path's text to `quality/replaced.json` in that change. `npm run check:replaced` fails if it ever comes back.

## Working on it

```bash
npm install
```

```bash
npm run demo
```

```bash
npm test
```

```bash
npm run verify
```

`verify` is run on the builder's own machine before every commit: formatting, types, the build checks in `scripts/check-*.mjs`, and every test.

Tests need no key, no network and no database server. Please keep it that way: a new model feature needs a stand-in path and a test that feeds the code a made-up model answer.

## Where to start

Open an issue first for anything larger than a small fix, using the bug or feature form. `ARCHITECTURE.md` shows where things live, `VERSIONS.md` shows what is being worked on now, and work outside the current version waits. Never put real patient data in an issue.

## Pull requests

- One change per pull request, with a test.
- A schema change is a new file in `migrations/`. Never edit a migration that has been released.
- If you change `server/engine/docx.ts`, say so clearly: it is shared with the OpenJetty engine.
- Say what you tested by hand. `MANUAL_TEST.md` is the list.

## Maintainer

Ajay (hello@openjetty.ai) maintains this project and decides what is merged and released. Conduct is covered by `CODE_OF_CONDUCT.md`; security reports by `SECURITY.md`. Changes are listed in `CHANGELOG.md`.

## Licence

By contributing you agree that your work is released under the MIT licence of this repository.
