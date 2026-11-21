/** What `UPGRADING.md` says about a migration that fails: it is undone, named, nothing after it runs, and a fixed file picks up where it stopped. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrate, openPglite } from "../server/db";

describe("a migration that fails during an upgrade", () => {
  it("is undone and named in the error, the ones before it stay, none after it runs, and the next start carries on from it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "scribe-migrations-"));
    writeFileSync(join(dir, "001_first.sql"), "CREATE TABLE first_made (x integer);");
    writeFileSync(join(dir, "002_broken.sql"), "CREATE TABLE half_made (x integer); SELECT no_such_function();");
    writeFileSync(join(dir, "003_after.sql"), "CREATE TABLE made_after (x integer);");
    const db = await openPglite();
    const tables = async (): Promise<string[]> =>
      (await db.q("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")).map((r) => r.tablename);

    await expect(migrate(db, dir)).rejects.toThrow(
      /^Migration 002_broken\.sql failed and was undone\. Nothing after it was run\. .*no_such_function/,
    );
    expect(await tables()).toEqual(["first_made", "schema_migrations"]); // half_made was undone with its file; made_after never ran
    expect((await db.q("SELECT name FROM schema_migrations")).map((r) => r.name)).toEqual(["001_first.sql"]);

    writeFileSync(join(dir, "002_broken.sql"), "CREATE TABLE half_made (x integer);"); // the fixed file
    expect(await migrate(db, dir)).toEqual(["002_broken.sql", "003_after.sql"]);
    expect(await tables()).toEqual(["first_made", "half_made", "made_after", "schema_migrations"]);
    expect(await migrate(db, dir)).toEqual([]); // nothing runs twice
    await db.close();
  });
});
