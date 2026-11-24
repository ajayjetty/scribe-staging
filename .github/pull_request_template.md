## What this changes and why

## How it was tested

The command you ran and its result, and anything checked by hand (`MANUAL_TEST.md`).

## Checklist

- [ ] No real patient data, name, key or password, in code, tests, screenshots or logs.
- [ ] `npm run verify` passes.
- [ ] A test shows the change working, and would fail without it.
- [ ] The clinician still reviews and signs every note. Nothing leaves without a person's yes.
- [ ] No medical advice, diagnosis, or claim of compliance or certification was added.
- [ ] A schema change is a new file in `migrations/`, and notes already signed still verify.
- [ ] A new README claim has its proof in `quality/CLAIMS.md`.
- [ ] If this replaces a path, the old one is gone and recorded in `quality/replaced.json`.
- [ ] `CHANGELOG.md` is updated if a user would notice.
