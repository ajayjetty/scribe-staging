# Upgrading

There has been no release yet, so there is no "last release" to upgrade from. This page says how an upgrade works and what has been proven about it, so that the first release can be held to it.

## How an upgrade works

Scribe keeps its schema in the numbered files in `migrations/`. When the app starts it runs every file it has not run before, in order, each in its own transaction, and records it in the `schema_migrations` table (`server/db.ts`). You do not run migrations by hand.

1. **Back up the database first.** With the compose file:

```bash
docker compose exec -T db pg_dump -U scribe scribe > scribe-backup.sql
```

2. Get the new version of the code.
3. Read `CHANGELOG.md` for that version. If it lists a step for you, do it.
4. Read `.env.example` for settings that are new. A new setting has a default; `npm run check:settings` keeps that file, the code and the compose file in step.
5. Start it again:

```bash
docker compose up -d --build
```

6. Read the start of the log. Each line is one piece of JSON. The migrations that ran are named on the line whose `event` is `db.migrated`. If a migration fails, its transaction is undone, the app does not start, and the line whose `event` is `start.failed` names the file.

```bash
docker compose logs app
```

## Going back

There are no "down" migrations. To go back, restore the backup from step 1 into an empty database and start the older version. Nothing else is supported. This removes the current database:

```bash
docker compose down -v
```

```bash
docker compose up -d db
```

```bash
docker compose exec -T db psql -U scribe scribe -c "CREATE ROLE scribe_app NOLOGIN"
```

```bash
docker compose exec -T db psql -v ON_ERROR_STOP=1 -q -U scribe scribe < scribe-backup.sql
```

The role is made first because a backup of one database does not carry it. Then start the app.

## What is promised about migrations

- A released migration is never edited. A change to the schema is a new file.
- No migration removes a table or a column that holds what people entered. So far none removes any table or column; `011` renames one column.
- Signed notes and approved documents made by an older version still verify after an upgrade.

## What has been proven

- `tests/structure.test.ts`, "upgrading a database made by the first version (K1)": a database is built with the first migration alone, filled as the first version would have filled it (a signed note, an approved document, an audit row), then every later migration is run and today's code reads it. The old signature still verifies and the old approval still holds. It is run locally, on the in-process database and on a real PostgreSQL.
- `tests/upgrade.test.ts`: a migration that fails is undone, the error names the file, the migrations before it stay, none after it runs, and once the file is fixed the next start carries on from it and runs nothing twice. (On the in-process database only.)
- `npm run check:settings`: every setting the code reads is in `.env.example` and is passed to the app by the compose file.

- `scripts/ci-real-use.sh` (hosted checks, last run 2026-11-29 and now off): the backup, throwing the database away, and the restore above, then signing in to what was restored.

## What has not been proven

- An upgrade of a database that real people have used. There is none.
- An upgrade from one release to the next: there are no releases yet. When there are, this page will name the versions and the automatic check will start from the last release, not from the first migration.
