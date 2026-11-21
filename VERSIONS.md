# Versions

Scribe moves one version at a time. Each version solves the user's problem further than the one before, and each has an exit gate that either passes or fails. Nothing is built at random.

## The rules

1. **One version at a time.** No task of a later version is started until the current version's gate has passed.
2. **A gate is pass or fail.** It is tied to a level of the project's quality standard (`QUALITY.md` in the private plan repository; verdicts in `quality/EVIDENCE.md`). A level is held only when every one of its checks passes or does not apply, with evidence.
3. **A task that needs the owner, a clinician or a model key is a gate item.** It is listed under the gate with who it waits for. It is never skipped in silence, and the gate does not pass around it.
4. **Work done ahead of its version does not count.** Its tick in `TASKS.md` is marked "early, re-verify at V2" (or the version it belongs to). The code stays. When that version becomes current, each early task is checked again against its proof before it counts.
5. **A passed version is tagged in git** (`v1`, `v2`, ...) on the commit where its gate passed, and the tag is recorded here with the date and the CI run.
6. `STATUS.md` shows progress by version at the top.

## Where things stand (2026-11-21)

| Version | Tasks | Counted as done | Gate | Tag |
|---|---|---|---|---|
| **V1** (current) | 1 to 20 | 20 of 20 | **Not passed.** Level 2 is not held: 15 of its checks are open | none |
| V2 | 21 to 68 | 0 of 48 (32 were done early and wait to be re-verified) | Not started | none |
| V3 | 69 to 151 | 0 of 83 | Not started | none |
| V4 | 152 to 200 | 0 of 49 | Not started | none |

---

## V1: it works from one command, it is honest, it is safe, and it is ready to be made public

**Tasks:** 1 to 20 (December 2026 in `TASKS.md`).

**The user's problem.** A clinician finishes a visit and still has a note and paperwork to write. A builder or a clinic that wants an open scribe has nothing it can run, read and trust in an afternoon.

**What a user can do after V1.** Start Scribe with one command on made-up data, with no key. Take a visit as typed text, a file or a recording; get a drafted note in which every line shows the words it came from; edit and sign it; fill a letter from the signed note and approve it; see who did what in the audit trail. Read exactly what is proven and what is not. With V1 the drafting is done by a stand-in that replays recorded drafts for the demo visits: V1 proves the flow and its safeguards, not the quality of a model.

**Exit gate (all must hold):**

1. Tasks 1 to 20 are ticked, each with its evidence in `STATUS.md`.
2. **Level 2 of the quality standard (public release) is held:** all 19 level 1 checks and all 47 level 2 checks pass or do not apply, in `quality/EVIDENCE.md`.
3. `npm run verify` passes, and the automatic checks are green on the commit to be tagged: tests on the in-process database, the same tests on a real PostgreSQL, the secret scan over the history, and `docker compose up` with a sign-in.
4. The owner has read `README.md`, `KNOWN_ISSUES.md` and `QUALITY-AUDIT.md` and said yes to the tag. Publishing is a separate decision and is the owner's alone.

**Gate status today: FAIL.**

| Part | Status |
|---|---|
| 1. Tasks 1 to 20 | Pass: 20 of 20, evidence in `STATUS.md` |
| 2. Level 2 held | **Fail.** Level 1 is held (17 pass, 2 do not apply). Of level 2's 47 checks, 27 pass, 5 do not apply, 15 are open |
| 3. Checks green | Pass on the latest commit checked; must be read again on the commit to be tagged |
| 4. Owner's yes | Not asked yet |

**Gate items: the 15 open level 2 checks, by who they wait for.**

| Waits for | Checks | What is needed |
|---|---|---|
| **The owner: a model key on file for this project** | C6, D2, D4, E2, E3, F1, F7, J3 | A real-model run of the evaluation, with its cost and time recorded. The stand-in cannot stand as the only proof of an AI flow. No other project's key may be used |
| **The owner** | H4, C5 | The list of names that must never appear, added as the repository secret `NAME_GUARD_WORDS`. Until then the name guard prints NOT RUN |
| **The owner** | N3 | His read of the known issues before a release |
| **The build session, in a real browser** | M1 | Colour contrast and phone width measured on the main screens. Structure already passes |
| **The build session** | B6 | A list tying each refusal sentence (about 67) to a test of its words. 28 are covered today |
| **The build session** | E4 | The check proves a line's words are in the transcript, not that the line reads them correctly. Needs a stated limit with a test, or a second check |
| **The build session** | N2 | Each known issue says how often it happens, or says "unknown" |

**A decision for the owner.** Eight of these checks need a real model, and a real model is what V2 is about. As the standard is written, V1 cannot pass without a key. The owner can either put a key on file so V1 passes in full, or rule that those eight checks belong to V2's gate, in which case V1 would be tagged as "level 2 except for the eight model checks" and described that way everywhere. The build session will not make that choice. Until the owner does, the strict reading stands.

Also for the owner before V1 is tagged: confirm the maintainer line in `CONTRIBUTING.md`, and the bars in `eval/README.md`.

---

## V2: a real model, real audio, and paperwork on realistic inputs

**Tasks:** 21 to 68 (January to March 2027).

**The user's problem.** V1 shows the flow with a stand-in. A clinic cannot use it until a real model drafts the note, a real recording becomes the transcript, and the forms filled are the ones payers and agencies actually send.

**What a user can do after V2.** Point Scribe at a hosted model or one on their own hardware, and see its measured quality on a fixed set anyone can rerun. Record a visit in the browser or on a phone, have it transcribed on their own server, see who said what, and play back the words behind a line. Fill a payer's own PDF form and more kinds of letters, with a source on every blank, and fill everything a note calls for in one step.

**Exit gate (all must hold):**

1. Tasks 21 to 68 are ticked with evidence. The 32 done early are each re-verified against their proof first.
2. Level 2 is still held on the commit to be tagged, with every new feature in `quality/CLAIMS.md`.
3. A recorded run of a real model on the evaluation set meets the bars in `eval/README.md` (no vital or medicine made up, at most 2% of lines not found, at most 10% of stated facts missed), with cost and time in `PERFORMANCE.md`.
4. A recorded run of a real transcription server on made-up recordings, with its word error rate.
5. A clinician has reviewed evaluation output using `docs/clinician-review.md`, and the review is recorded.
6. The owner's yes to the tag.

**Gate items known now:** a model key or a local model server (21, 22); a real transcription server and made-up recordings read aloud (37, 46); a clinician (36's first review); playback checked by ear (39); chunked upload (43); the offline worker registering in a real browser (51).

**Done early, waiting to be re-verified at V2 (they do not count today):** 23 to 36; 38, 40 to 42, 44, 45, 47 to 50, 52, 53; 54 to 57, 62, 63.

---

## V3: depth and connections

**Tasks:** 69 to 151 (April to August 2027).

**The user's problem.** A note and a letter are the start. The work around them is codes for billing, getting the signed note into the record system, prior authorization from request to decision, the queue of things staff are waiting on, and a view across visits.

**What a user can do after V3.** A coder works a queue of signed notes with suggested codes beside the note's own words. A signed note and its typed facts leave as standard FHIR resources, and Scribe launches from a record system's sandbox. A prior authorization is a tracked record from the clinician's words to the payer's decision. Staff see what is waiting for them. A clinician or analyst sees values across visits, always shown as association for review: never as cause, never as a diagnosis.

**Exit gate (all must hold):**

1. Tasks 69 to 151 are ticked with evidence.
2. Level 2 is still held on the commit to be tagged. Every new table has its wall test, its one writer, and its row in the reviewed lists; every new claim has its row in `quality/CLAIMS.md`.
3. Nothing is sent anywhere without a person's yes: each new outgoing step (a bundle, a message, a packet) has a test that no call is made before approval.
4. Every analysis page carries the association wording, held by the wording test.
5. The level 3 checks that V3's work touches are recorded in `quality/EVIDENCE.md` as pass or fail, so V4 starts from a known list.
6. The owner's yes to the tag.

**Gate items known now:** a record system's sandbox and its terms; any code set that needs the organisation's own licence; a payer reference server for the prior-authorization calls.

---

## V4: enterprise ready, release 1.0

**Tasks:** 152 to 200 (September to November 2027).

**The user's problem.** A hospital or health system cannot adopt software on a builder's word. It needs its own sign-on, its own retention rules and keys, an audit trail it can search, an outside review, measured performance, and an upgrade path it can rely on. Patients need a summary they can read, in their language.

**What a user can do after V4.** Sign in with the organisation's identity system, set retention, hold its own keys, read the audit trail by person and by record. Give a patient an approved summary in English or Spanish by a link that expires. Take Scribe from a fork to a product by following a guide. Read an outside security review and measured figures.

**Exit gate (all must hold):**

1. Tasks 152 to 200 are ticked with evidence.
2. **Level 3 of the quality standard (enterprise ready) is held:** all 84 checks pass or do not apply.
3. An outside security review is done and its findings are fixed or listed.
4. An upgrade from the V1 tag, and from each later tag, runs on a copy of old data in the automatic checks.
5. A round of clinician review on the evaluation set is published with the reviewers' consent.
6. The owner's yes to the tag and, separately, to the release.

**Gate items known now:** the outside reviewer; clinicians for the review round; a fluent reader for each language offered; the owner's decision on publishing.

---

## Tags

No version has passed its gate. No tag has been made.
