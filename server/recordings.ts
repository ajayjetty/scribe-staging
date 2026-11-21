/** Removing recordings that have outlived their organisation's rule. */
import type { Db } from "./db";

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
      await q("INSERT INTO audit_events (org_id, action, detail) VALUES ($1, 'purge_recordings', $2)", [
        org,
        `${n} recording${n === 1 ? "" : "s"} past the keep time removed`,
      ]);
    return gone.length;
  });
}
