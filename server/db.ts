/**
 * One small door to the database, with two drivers behind it: a real Postgres (postgres.js) and an
 * in-process Postgres (PGlite) for tests and the no-Docker demo. Both speak the same SQL, row rules included.
 */
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export type Row = Record<string, any>;
/** Run one statement. Numbered parameters ($1, $2). */
export type Q = (text: string, params?: unknown[]) => Promise<Row[]>;

export interface Db {
  /** A statement as the app's own login: OUTSIDE the wall. Use only for sign-in lookup, migrations and seeding. */
  q: Q;
  /** One transaction. `exec` runs several statements at once, no parameters, inside it. */
  tx<T>(fn: (q: Q, exec: (sql: string) => Promise<void>) => Promise<T>): Promise<T>;
  /** Several statements at once, no parameters (migrations). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

export async function openPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  const sql = postgres(url, { max: 5, onnotice: () => {} });
  const run =
    (c: any): Q =>
    async (text, params = []) =>
      Array.from(await c.unsafe(text, params as any[])) as Row[];
  return {
    q: run(sql),
    tx: (fn) =>
      sql.begin((tx) =>
        fn(run(tx), async (text) => {
          await tx.unsafe(text);
        }),
      ) as Promise<any>,
    exec: async (text) => {
      await sql.unsafe(text);
    },
    close: () => sql.end(),
  };
}

/** `dir` empty: in memory, gone when the process ends (tests). */
export async function openPglite(dir = ""): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true });
  const pg = dir ? new PGlite(dir) : new PGlite();
  await pg.waitReady;
  const run =
    (c: any): Q =>
    async (text, params = []) =>
      (await c.query(text, params)).rows as Row[];
  // PGlite is one connection: transactions are queued one after another so two requests cannot interleave.
  let last: Promise<unknown> = Promise.resolve();
  const queued = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => {});
    return next;
  };
  return {
    q: (text, params) => queued(() => run(pg)(text, params)),
    tx: (fn) =>
      queued(
        () =>
          pg.transaction((tx: any) =>
            fn(run(tx), async (text) => {
              await tx.exec(text);
            }),
          ) as Promise<any>,
      ),
    exec: (text) =>
      queued(async () => {
        await pg.exec(text);
      }),
    close: () => pg.close(),
  };
}

/** Runs each file of migrations/ once, in name order, each in its own transaction. */
export async function migrate(db: Db, dir = "migrations"): Promise<string[]> {
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await db.q("SELECT name FROM schema_migrations")).map((r) => r.name));
  const ran: string[] = [];
  for (const name of readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    if (done.has(name)) continue;
    const body = readFileSync(join(dir, name), "utf8");
    await db
      .tx(async (q, exec) => {
        await exec(body);
        await q("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      })
      .catch((e: unknown) => {
        // Say which file, so the person upgrading knows where it stopped. The database's own words follow.
        throw new Error(`Migration ${name} failed and was undone. Nothing after it was run. ${e instanceof Error ? e.message : ""}`, {
          cause: e,
        });
      });
    ran.push(name);
  }
  return ran;
}
