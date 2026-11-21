# Reviewed list: every delete in the code (check K3)

Command: `git grep -n -i -E 'delete from|\.delete\(' -- server scripts`. Reviewed 2026-11-21. Nothing here removes a row a user made, except the one rule an organisation chooses for itself.

| Where | What it deletes | Why it is allowed |
|---|---|---|
| `server/recordings.ts` | Recordings older than the number of days an organisation's admin set under Settings | The organisation chose "keep for N days, then remove". Each run leaves an audit row per organisation. The default is not to keep recordings at all. This is the only delete of stored rows in the product |
| `server/engine/loginLimit.ts` (three places) | Entries of an in-memory map that counts wrong passwords | Not stored rows. The counts are held in memory for fifteen minutes by design |
| `server/views/layout.ts` | An old copy of the browser's own cache of the style sheet and the offline page | Not a database, and holds nothing about anyone |

Held by the database as well: migration `014` takes the right to delete away from the role the app works as, on every table. `tests/quality.test.ts` ("the role the app works as cannot delete from any table") fails if a grant comes back or if another delete appears in `server` or `scripts`.
