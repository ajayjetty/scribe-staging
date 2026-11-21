/** A fresh in-memory database with the schema and the made-up demo data, and the stand-in model. No key, no network. */
import { migrate, openPglite, type Db, type Q } from "../server/db";
import { seedDemo } from "../server/demo/seed";
import { setModel } from "../server/model";
import { standinModel } from "../server/model/standin";
import { inOrg } from "../server/wall";
import type { User } from "../server/notes";
import type { Role } from "../server/approvals";

export type World = { db: Db; orgA: number; orgB: number; user: (org: number, role: Role) => Promise<User> };

export async function world(): Promise<World> {
  const db = await openPglite();
  await migrate(db);
  await seedDemo(db);
  setModel(standinModel());
  const orgs = await db.q("SELECT id FROM orgs ORDER BY id");
  const user = async (org: number, role: Role): Promise<User> => {
    const u = (await db.q("SELECT id, org_id, email, name, role, credentials FROM users WHERE org_id = $1 AND role = $2 ORDER BY id LIMIT 1", [org, role]))[0];
    return { id: u.id, orgId: u.org_id, email: u.email, name: u.name, role: u.role, credentials: u.credentials };
  };
  return { db, orgA: orgs[0].id, orgB: orgs[1].id, user };
}

export const within = <T>(w: World, org: number, fn: (q: Q) => Promise<T>): Promise<T> => inOrg(w.db, org, fn);

/** The id of an organisation's visit whose reason holds these words. */
export async function visitId(w: World, org: number, reason: string): Promise<number> {
  return (await within(w, org, (q) => q("SELECT id FROM visits WHERE reason ILIKE $1", [`%${reason}%`])))[0].id;
}
