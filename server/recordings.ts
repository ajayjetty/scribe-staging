/**
 * RECORDINGS: the one place that writes the `recordings` table. Keeping a visit's recording, and removing
 * recordings that have outlived their organisation's rule.
 */
import type { Db, Q } from "./db";
import { auditByTheApp } from "./audit";

export type NewRecording = { orgId: number; visitId: number; fileName: string; mimeType: string; bytes: Buffer; transcribedBy: string };

/** Keep the recording a visit's transcript was made from. */
export async function saveRecording(q: Q, r: NewRecording): Promise<void> {
  await q("INSERT INTO recordings (org_id, visit_id, file_name, mime_type, bytes, transcribed_by) VALUES ($1,$2,$3,$4,$5,$6)", [
    r.orgId,
    r.visitId,
    r.fileName,
    r.mimeType,
    r.bytes,
    r.transcribedBy,
  ]);
}

/**
 * Removes every recording older than its organisation's keep time (rule "days"). Organisations that keep
 * recordings, or never store them, are left alone. Runs as the app's own login because it works across
 * organisations; it touches nothing but the recordings table and leaves one audit row per organisation.
 */
export async function purgeRecordings(db: Db): Promise<number> {
  return db.tx(async (q) => {
    const gone = await q(`DELETE FROM recordings r USING orgs o
      WHERE o.id = r.org_id AND o.recording_policy = 'days' AND r.created_at < now() - make_interval(days => o.recording_keep_days) RETURNING r.org_id`);
    const perOrg = new Map<number, number>();
    for (const g of gone) perOrg.set(g.org_id, (perOrg.get(g.org_id) ?? 0) + 1);
    for (const [org, n] of perOrg)
      await auditByTheApp(q, org, "purge_recordings", `${n} recording${n === 1 ? "" : "s"} past the keep time removed`);
    return gone.length;
  });
}
