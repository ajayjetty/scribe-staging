/** WHO LETTERS GO TO: the one place that writes the `recipients` table. The contract is `recipient` in server/kinds.ts. */
import type { Q, Row } from "./db";
import { audit, changed } from "./audit";
import { Refused } from "./approvals";
import { insertSql, NotFound, parseKind } from "./kinds";
import type { User } from "./notes";

export const listRecipients = (q: Q): Promise<Row[]> => q("SELECT * FROM recipients WHERE removed_at IS NULL ORDER BY lower(name), id");

/** One recipient still in the directory of the caller's own organisation. */
export async function getRecipient(q: Q, id: number): Promise<Row> {
  const r = (await q("SELECT * FROM recipients WHERE id = $1 AND removed_at IS NULL", [id]))[0];
  if (!r) throw new NotFound("That recipient was not found.");
  return r;
}

export async function addRecipient(q: Q, user: User, input: Record<string, unknown>): Promise<number> {
  if (user.role === "clinician") throw new Refused("Staff and admins keep the recipient directory.");
  const cols = parseKind("recipient", input);
  const ins = insertSql("recipients", { org_id: user.orgId, created_by: user.id, ...cols });
  const id = (await q(ins.text, ins.params))[0].id as number;
  await audit(q, user, "add_recipient", { kind: "recipient", id }, String(cols.name), changed(null, cols, Object.keys(cols)));
  return id;
}

/** Marked removed: it no longer fills new letters, and letters already made keep what they say. */
export async function removeRecipient(q: Q, user: User, id: number): Promise<void> {
  if (user.role === "clinician") throw new Refused("Staff and admins keep the recipient directory.");
  const r = await getRecipient(q, id);
  await q("UPDATE recipients SET removed_at = now(), removed_by = $1 WHERE id = $2", [user.id, id]);
  await audit(q, user, "remove_recipient", { kind: "recipient", id }, r.name, [{ field: "removed", before: false, after: true }]);
}
