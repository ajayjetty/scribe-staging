/**
 * AN ORGANISATION'S OWN NOTE FORMATS: the one place that writes the `note_formats` table.
 * The built-in formats and the rules a format must meet live in server/kinds.ts.
 */
import type { Q } from "./db";

/** Add a format already checked by `parseFormat`. Gives back its id. */
export async function addFormat(q: Q, f: { orgId: number; label: string; sections: unknown; createdBy: number }): Promise<number> {
  const rows = await q(
    "INSERT INTO note_formats (org_id, label, sections, created_by) VALUES ($1, $2, ($3::text)::jsonb, $4) RETURNING id",
    [f.orgId, f.label, JSON.stringify(f.sections), f.createdBy],
  );
  return rows[0].id;
}

/** Mark a format removed. Gives back its label, or null when there is no such format here. Notes drafted in it keep it. */
export async function removeFormat(q: Q, formatId: number): Promise<string | null> {
  const done = await q("UPDATE note_formats SET removed_at = now() WHERE id = $1 AND removed_at IS NULL RETURNING label", [formatId]);
  return done.length ? done[0].label : null;
}
