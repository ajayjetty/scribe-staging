# Build 17: Meeting to tasks

Branch `build/b17-meeting-tasks`, cut from `v2-work` at `4f47b2c` on 2026-12-05.

## What it does
A huddle, call or set of meeting notes is drafted into tasks, follow-ups and patient record updates (phone, insurer, member id). Each proposal carries the exact words it came from. Staff accept or drop each one. A record update changes the record only on accept, with before, after and the words in the audit trail. Nothing is sent. Pages: `/meetings`, `/meetings/:id`, `/tasks`. Migration 025.

## Where it stands
| Check | State | Proof |
|---|---|---|
| Built | Yes, 2026-12-04 | commits `cc56a64`, `44366c5` on `v2-work` |
| Free tests | 266 pass (verify), 266 pass (test:postgres), laptop, 2026-12-04 | `tests/meetings.test.ts`, `tests/meetings.http.test.ts` |
| Real-model test | Not run | Paid; command, model and cost go to the orchestrator next turn |
| Hand test | Not run | |
| Open or closed | Open | |

The stand-in model replays one made-up huddle; no real-model output for meetings exists yet. The real-model round of 2026-12-03 ($1.81) covered visit drafting, not meetings.

## Next
1. Write the exact command, model and cost of a real-model meeting check for the orchestrator to run.
2. Record its result in METRICS.md with the rule written before the run.

## Only Ajay decides
- The paid real-model meeting check.
- Whether staff may accept insurer and member id changes (open question in `docs/plans/17-meeting-to-tasks.md`).

## Publishing files
README.md, CHANGELOG.md and STATUS.md exist in the repo. METRICS.md does not exist yet; it is written with the first measured meeting result.
