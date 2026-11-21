/**
 * THE WALL BETWEEN ORGANISATIONS.
 *
 * Every table of an organisation's data has a row rule comparing its org_id with current_org_id().
 * The rules bind a role that cannot bypass them (scribe_app). Each piece of work says, inside its
 * own transaction, "I am that role, working for organisation N":
 *
 *     BEGIN
 *     SET LOCAL ROLE scribe_app;  set app.org_id = 'N' for this transaction
 *     <the work>
 *     COMMIT
 *
 * LOCAL means Postgres forgets both at COMMIT or ROLLBACK, so nothing stays on a pooled connection
 * for the next request to inherit. Inside the wall, a query cannot read or write another
 * organisation's rows whatever its WHERE clause says: a mistake returns nothing.
 *
 * The method is the OpenJetty engine's (server/tenant.ts), rewritten small. Here there is no off switch.
 */
import type { Db, Q } from "./db";

export const WALL_ROLE = "scribe_app";

export function usableOrgId(id: unknown): id is number {
  return typeof id === "number" && Number.isInteger(id) && id > 0;
}

/** Run `fn` with every query inside it walled to one organisation, in one transaction. */
export function inOrg<T>(db: Db, orgId: number, fn: (q: Q) => Promise<T>): Promise<T> {
  if (!usableOrgId(orgId)) throw new Error(`Refusing to work for organisation ${JSON.stringify(orgId)}`);
  return db.tx(async (q) => {
    await q(`SET LOCAL ROLE ${WALL_ROLE}`);
    await q("SELECT set_config('app.org_id', $1, true)", [String(orgId)]);
    return fn(q);
  });
}
