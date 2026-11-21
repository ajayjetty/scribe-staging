/** A fresh in-memory database with the schema and the made-up demo data, and the stand-in model. No key, no network. */
import { randomBytes } from "node:crypto";
import { migrate, openPglite, openPostgres, type Db, type Q } from "../server/db";
import { seedDemo } from "../server/demo/seed";
import { setModel } from "../server/model";
import { standinModel } from "../server/model/standin";
import { inOrg } from "../server/wall";
import type { User } from "../server/notes";
import type { Role } from "../server/approvals";

/**
 * In memory by default. With TEST_DATABASE_URL set (npm run test:postgres), each test file gets its own
 * new database on that real PostgreSQL server, dropped again when the file is done.
 */
async function freshDb(): Promise<Db> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) return openPglite();
  const name = `scribe_test_${randomBytes(6).toString("hex")}`;
  const admin = await openPostgres(url);
  await admin.exec(`CREATE DATABASE ${name}`);
  const target = new URL(url);
  target.pathname = `/${name}`;
  const db = await openPostgres(target.toString());
  return {
    ...db,
    close: async () => {
      await db.close();
      await admin.exec(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.close();
    },
  };
}

export type World = { db: Db; orgA: number; orgB: number; user: (org: number, role: Role) => Promise<User> };

export async function world(): Promise<World> {
  const db = await freshDb();
  await migrate(db);
  await seedDemo(db);
  setModel(standinModel());
  const orgs = await db.q("SELECT id FROM orgs ORDER BY id");
  const user = async (org: number, role: Role): Promise<User> => {
    const u = (
      await db.q("SELECT id, org_id, email, name, role, credentials FROM users WHERE org_id = $1 AND role = $2 ORDER BY id LIMIT 1", [
        org,
        role,
      ])
    )[0];
    return { id: u.id, orgId: u.org_id, email: u.email, name: u.name, role: u.role, credentials: u.credentials };
  };
  return { db, orgA: orgs[0].id, orgB: orgs[1].id, user };
}

export const within = <T>(w: World, org: number, fn: (q: Q) => Promise<T>): Promise<T> => inOrg(w.db, org, fn);

/** The id of an organisation's visit whose reason holds these words. */
export async function visitId(w: World, org: number, reason: string): Promise<number> {
  return (await within(w, org, (q) => q("SELECT id FROM visits WHERE reason ILIKE $1", [`%${reason}%`])))[0].id;
}
