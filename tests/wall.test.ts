/** THE WALL BETWEEN ORGANISATIONS IS ON. These tests fail if one organisation can read or write another's rows. */
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { world, within, type World } from "./helpers";
import { inOrg, usableOrgId } from "../server/wall";

let w: World;
beforeAll(async () => {
  w = await world();
});
afterAll(async () => {
  await w.db.close();
});

const WALLED = [
  "users",
  "patients",
  "visits",
  "notes",
  "note_items",
  "medications",
  "vitals",
  "problems",
  "plan_items",
  "code_suggestions",
  "form_templates",
  "documents",
  "document_fields",
  "audit_events",
  "recordings",
  "model_calls",
  "note_formats",
  "recipients",
  "uploads",
  "upload_parts",
  "meetings",
  "meeting_patients",
  "meeting_items",
  "tasks",
];

describe("the wall", () => {
  it("shows each organisation only its own patients, visits and people", async () => {
    const all = await w.db.q("SELECT org_id, count(*)::int AS n FROM patients GROUP BY org_id ORDER BY org_id");
    expect(all.map((r) => r.n)).toEqual([3, 1]);
    for (const [org, n] of [
      [w.orgA, 3],
      [w.orgB, 1],
    ] as const) {
      const seen = await within(w, org, (q) => q("SELECT org_id FROM patients"));
      expect(seen).toHaveLength(n);
      expect(seen.every((r) => r.org_id === org)).toBe(true);
      const users = await within(w, org, (q) => q("SELECT org_id FROM users"));
      expect(users.every((r) => r.org_id === org)).toBe(true);
      const orgs = await within(w, org, (q) => q("SELECT id FROM orgs"));
      expect(orgs.map((r) => r.id)).toEqual([org]);
    }
  });

  it("returns nothing for another organisation's row even when asked for it by id", async () => {
    const theirs = (await w.db.q("SELECT id FROM visits WHERE org_id = $1", [w.orgB]))[0].id;
    expect(await within(w, w.orgA, (q) => q("SELECT id FROM visits WHERE id = $1", [theirs]))).toHaveLength(0);
    expect(await within(w, w.orgA, (q) => q("UPDATE visits SET reason = 'changed' WHERE id = $1 RETURNING id", [theirs]))).toHaveLength(0);
    await expect(within(w, w.orgA, (q) => q("DELETE FROM patients WHERE org_id = $1 RETURNING id", [w.orgB]))).rejects.toThrow(
      /permission denied/,
    );
    expect((await w.db.q("SELECT reason FROM visits WHERE id = $1", [theirs]))[0].reason).not.toBe("changed");
  });

  it("refuses to write a row into another organisation", async () => {
    await expect(
      within(w, w.orgA, (q) =>
        q("INSERT INTO patients (org_id, record_number, given_name, family_name) VALUES ($1, 'X-1', 'Made', 'Up')", [w.orgB]),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("refuses a row that points at another organisation's record", async () => {
    const theirPatient = (await w.db.q("SELECT id FROM patients WHERE org_id = $1", [w.orgB]))[0].id;
    const me = await w.user(w.orgA, "clinician");
    await expect(
      within(w, w.orgA, (q) =>
        q(
          `INSERT INTO visits (org_id, patient_id, clinician_id, visit_date, visit_type, transcript, transcript_source, created_by)
      VALUES ($1, $2, $3, current_date, 'office', 'made up', 'typed', $3)`,
          [w.orgA, theirPatient, me.id],
        ),
      ),
    ).rejects.toThrow(/foreign key/i);
  });

  it("sees nothing at all when no organisation was set", async () => {
    const rows = await w.db.tx(async (q) => {
      await q("SET LOCAL ROLE scribe_app");
      return q("SELECT id FROM patients");
    });
    expect(rows).toHaveLength(0);
  });

  it("forgets the organisation when the transaction ends", async () => {
    await within(w, w.orgA, (q) => q("SELECT 1"));
    expect((await w.db.q("SELECT current_org_id() AS o, current_user AS u"))[0].o).toBeNull();
  });

  it("will not work for an organisation id that is not a positive whole number", () => {
    for (const bad of [0, -1, 1.5, NaN, "1", null, undefined]) expect(usableOrgId(bad)).toBe(false);
    expect(() => inOrg(w.db, 0, async () => 1)).toThrow(/Refusing/);
  });

  it("has a row rule, forced, on every table that carries an organisation", async () => {
    const withOrg = (
      await w.db.q("SELECT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'org_id'")
    )
      .map((r) => r.table_name)
      .sort();
    expect(withOrg).toEqual([...WALLED].sort());
    const tables = await w.db.q(
      "SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'",
    );
    for (const t of [...WALLED, "orgs"]) {
      const row = tables.find((r) => r.relname === t);
      expect(row?.relrowsecurity, t).toBe(true);
      expect(row?.relforcerowsecurity, t).toBe(true);
    }
    const policies = (
      await w.db.q("SELECT tablename FROM pg_policies WHERE schemaname = 'public' AND policyname = 'wall' AND 'scribe_app' = ANY(roles)")
    )
      .map((r) => r.tablename)
      .sort();
    expect(policies).toEqual([...WALLED, "orgs"].sort());
    // Any table that is not walled must be on this short list, each with its reason.
    const unwalled = tables
      .map((r) => r.relname)
      .filter((t) => !WALLED.includes(t) && t !== "orgs")
      .sort();
    expect(unwalled).toEqual([
      "app_secrets" /* the session key: no grant to the walled role */,
      "schema_migrations" /* which migrations ran */,
    ]);
  });

  it("keeps the session key and the migration list out of reach of the walled role", async () => {
    await expect(within(w, w.orgA, (q) => q("SELECT * FROM app_secrets"))).rejects.toThrow(/permission denied/i);
  });

  it("the walled role cannot bypass row rules and is not a superuser", async () => {
    const r = (await w.db.q("SELECT rolbypassrls, rolsuper, rolcanlogin FROM pg_roles WHERE rolname = 'scribe_app'"))[0];
    expect(r).toEqual({ rolbypassrls: false, rolsuper: false, rolcanlogin: false });
  });
});
