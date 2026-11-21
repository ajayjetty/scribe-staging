/** Structure that is enforced, not left to habit: module boundaries (A2), every table reviewed (B3), and an upgrade from the first schema (K1). */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "../server/approvals";
import { makeDocx } from "../server/docxBuild";
import { textOf } from "../server/engine/docx";
import { migrate, openPglite, openPostgres, type Db } from "../server/db";
import { KINDS } from "../server/kinds";
import { exportNote, getNote, type User } from "../server/notes";
import { exportDocument, getDocument, getTemplate } from "../server/paperwork";
import { inOrg } from "../server/wall";

const files: string[] = [];
const walk = (dir: string): void => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".ts")) files.push(p);
  }
};
walk("server");
/**
 * What a file imports at run time: the text between the quotes of each `from "..."`. An `import type` line is
 * left out: it names a shape for the type checker and brings no code with it.
 */
const importsOf = (file: string): string[] =>
  [...readFileSync(file, "utf8").matchAll(/^\s*(import|export)(\s+type)?[^;]*?from\s+"([^"]+)"/gm)].filter((m) => !m[2]).map((m) => m[3]);
const offenders = (inFolder: (f: string) => boolean, forbidden: (spec: string, file: string) => boolean): string[] =>
  files.filter(inFolder).flatMap((f) =>
    importsOf(f)
      .filter((s) => forbidden(s, f))
      .map((s) => `${f} imports ${s}`),
  );

describe("module boundaries (A2)", () => {
  it("the copied engine files stand alone: they import only each other and outside packages", () => {
    expect(
      offenders(
        (f) => f.startsWith("server/engine/"),
        (s) => s.startsWith("../"),
      ),
    ).toEqual([]);
  });
  it("the model providers know nothing of the database, the wall, the routes or the pages", () => {
    const no = ["../db", "../wall", "../auth", "../app", "../notes", "../paperwork", "../audit", "../modelCalls"];
    expect(
      offenders(
        (f) => f.startsWith("server/model/"),
        (s) => no.includes(s) || s.startsWith("../routes") || s.startsWith("../views"),
      ),
    ).toEqual([]);
  });
  it("the pages never reach the database: they are given data and return HTML", () => {
    const no = ["../db", "../wall", "../auth", "../app", "../audit", "../modelCalls", "../model", "../env"];
    expect(
      offenders(
        (f) => f.startsWith("server/views/"),
        (s) => no.includes(s) || s.startsWith("../routes") || s.startsWith("../model/"),
      ),
    ).toEqual([]);
  });
  it("only the web layer knows about the web framework, and nothing below it imports the routes", () => {
    const web = (f: string): boolean =>
      f === "server/app.ts" || f.startsWith("server/routes/") || f === "server/auth.ts" || f === "server/engine/cookies.ts";
    expect(
      offenders(
        (f) => !web(f),
        (s) => ["express", "multer", "cookie-parser"].includes(s),
      ),
    ).toEqual([]);
    expect(
      offenders(
        (f) => f !== "server/app.ts" && !f.startsWith("server/routes/"),
        (s) => s.includes("/routes/") || s === "./app" || s === "../app",
      ),
    ).toEqual(["server/index.ts imports ./app"]);
  });
  it("the product never imports its tests, its scripts or its evaluation", () => {
    expect(
      offenders(
        () => true,
        (s) => /(^|\/)(tests|scripts|eval)\//.test(s),
      ),
    ).toEqual([]);
  });
});

async function fresh(upTo?: number): Promise<{ db: Db; close: () => Promise<void> }> {
  const url = process.env.TEST_DATABASE_URL;
  let db: Db, close: () => Promise<void>;
  if (!url) {
    db = await openPglite();
    close = () => db.close();
  } else {
    const name = `scribe_struct_${Math.random().toString(16).slice(2, 12)}`;
    const admin = await openPostgres(url);
    await admin.exec(`CREATE DATABASE ${name}`);
    const target = new URL(url);
    target.pathname = `/${name}`;
    db = await openPostgres(target.toString());
    close = async () => {
      await db.close();
      await admin.exec(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.close();
    };
  }
  if (upTo === undefined) await migrate(db);
  else {
    // Only the first `upTo` migrations, as a database made by an early version would have.
    await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
    for (const name of readdirSync("migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .slice(0, upTo)) {
      await db.tx(async (q, exec) => {
        await exec(readFileSync(join("migrations", name), "utf8"));
        await q("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      });
    }
  }
  return { db, close };
}

describe("every stored value has a real type (B3)", () => {
  it("each table is typed by a contract or is on the reviewed list with its reason; a new table or a new JSON column fails this until someone reviews it", async () => {
    const { db, close } = await fresh();
    const reviewed = JSON.parse(readFileSync("quality/tables.json", "utf8")) as {
      reviewed: Record<string, string>;
      jsonColumns: Record<string, string>;
    };
    const tables = (await db.q("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).map((r) => r.tablename as string).sort();
    const contract = Object.values(KINDS).map((k) => k.table);
    expect(tables.filter((t) => !contract.includes(t)).sort()).toEqual(Object.keys(reviewed.reviewed).sort());
    for (const why of Object.values(reviewed.reviewed)) expect(why.length).toBeGreaterThan(20);
    const json = (
      await db.q(
        "SELECT table_name || '.' || column_name AS c FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('json', 'jsonb') ORDER BY 1",
      )
    ).map((r) => r.c);
    expect(json).toEqual(Object.keys(reviewed.jsonColumns).sort());
    // A figure is never kept as text: every column of the typed clinical tables that holds a number is numeric, with its unit beside it.
    const figures = await db.q(
      "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND (table_name, column_name) IN (('medications','dose_value'),('vitals','value'),('vitals','value2'))",
    );
    expect(figures.map((f) => f.data_type)).toEqual(["numeric", "numeric", "numeric"]);
    const units = await db.q(
      "SELECT conname FROM pg_constraint WHERE conname IN ('medications_dose_unit_check', 'vitals_unit_check', 'vitals_kind_check')",
    );
    expect(units).toHaveLength(3);
    await close();
  });
});

describe("upgrading a database made by the first version (K1)", () => {
  it("every later migration runs on it, and what was signed and approved then is still read, intact and exportable by today's code", async () => {
    const { db, close } = await fresh(1);
    // Rows as the first schema stored them, written with plain SQL so nothing of today's code shapes them.
    const org = (
      await db.q("INSERT INTO orgs (name, address, phone) VALUES ('Made-up Early Clinic (demo)', '1 Old Road', '555-0001') RETURNING id")
    )[0].id as number;
    const uid = (
      await db.q(
        "INSERT INTO users (org_id, email, name, credentials, role, password_hash) VALUES ($1, 'early@clinic.demo', 'Dr. Early Adopter', 'MD', 'clinician', 'x') RETURNING id",
        [org],
      )
    )[0].id as number;
    const pid = (
      await db.q(
        "INSERT INTO patients (org_id, record_number, given_name, family_name, date_of_birth, insurer_name, member_id) VALUES ($1, 'E-1', 'Made', 'Up (demo)', '1980-02-03', 'Example Health Plan', 'EX-1') RETURNING id",
        [org],
      )
    )[0].id as number;
    const transcript = "Clinician: Your blood pressure is 120 over 80. I think this is a tension headache.";
    const vid = (
      await db.q(
        "INSERT INTO visits (org_id, patient_id, clinician_id, visit_date, visit_type, reason, transcript, transcript_source, created_by) VALUES ($1,$2,$3,'2026-01-05','office','Headache',$4,'typed',$3) RETURNING id",
        [org, pid, uid, transcript],
      )
    )[0].id as number;
    const nid = (
      await db.q(
        "INSERT INTO notes (org_id, visit_id, format, version, drafted_by) VALUES ($1,$2,'soap',1,'an early model') RETURNING id",
        [org, vid],
      )
    )[0].id as number;
    const items: Array<[string, string]> = [
      ["objective", "Blood pressure 120/80."],
      ["assessment", "Tension headache."],
    ];
    for (const [i, [section, text]] of items.entries()) {
      await db.q(
        "INSERT INTO note_items (org_id, note_id, section, position, text, source, source_start, source_end, source_words) VALUES ($1,$2,$3,$4,$5,'transcript',11,47,'Your blood pressure is 120 over 80.')",
        [org, nid, section, i, text],
      );
    }
    await db.q(
      "INSERT INTO vitals (org_id, note_id, kind, value, value2, unit, as_said, source, source_start, source_end) VALUES ($1,$2,'blood_pressure',120,80,'mmHg','120 over 80','transcript',34,45)",
      [org, nid],
    );
    // The signature fingerprint exactly as the first version computed it.
    const signedHash = fingerprint({
      format: "soap",
      version: 1,
      items: items.map(([s, t]) => [s, t, "transcript"]),
      facts: [[], [["blood_pressure", "120", "80", "mmHg"]], [], []],
    });
    await db.q("UPDATE notes SET status = 'signed', signed_by = $1, signed_at = '2026-01-05 10:00+00', signed_hash = $2 WHERE id = $3", [
      uid,
      signedHash,
      nid,
    ]);
    const docx = makeDocx([{ text: "Patient: [Patient Name]" }, { text: "Assessment: [Assessment]" }]);
    const tid = (
      await db.q(
        "INSERT INTO form_templates (org_id, name, kind, docx, blank_map, created_by) VALUES ($1,'Early letter','other',$2,($3::text)::jsonb,$4) RETURNING id",
        [org, docx, JSON.stringify({ "[Patient Name]": "patient.fullName", "[Assessment]": "note.assessment" }), uid],
      )
    )[0].id as number;
    const did = (
      await db.q(
        "INSERT INTO documents (org_id, note_id, note_version, template_id, kind, title, created_by) VALUES ($1,$2,1,$3,'other','Early letter',$4) RETURNING id",
        [org, nid, tid, uid],
      )
    )[0].id as number;
    const fields: Array<[string, string, string]> = [
      ["[Patient Name]", "Made Up (demo)", "record"],
      ["[Assessment]", "Tension headache.", "note"],
    ];
    for (const [token, value, source] of fields)
      await db.q("INSERT INTO document_fields (org_id, document_id, token, label, value, source) VALUES ($1,$2,$3,$3,$4,$5)", [
        org,
        did,
        token,
        value,
        source,
      ]);
    const approvedHash = fingerprint({ note: nid, version: 1, template: tid, fields: fields.map(([t, v, s]) => [t, v, s]).sort() });
    await db.q(
      "UPDATE documents SET status = 'approved', approved_by = $1, approved_at = '2026-01-05 11:00+00', approved_hash = $2 WHERE id = $3",
      [uid, approvedHash, did],
    );
    await db.q("INSERT INTO audit_events (org_id, user_id, action, subject_kind, subject_id) VALUES ($1,$2,'sign_note','note',$3)", [
      org,
      uid,
      nid,
    ]);

    // Now every migration since.
    const ran = await migrate(db);
    expect(ran.length).toBe(readdirSync("migrations").filter((f) => f.endsWith(".sql")).length - 1);
    expect(ran[0]).toBe("002_recordings.sql");

    // Today's code reads the old rows.
    const user: User = { id: uid, orgId: org, email: "early@clinic.demo", name: "Dr. Early Adopter", role: "clinician", credentials: "MD" };
    const full = await inOrg(db, org, (q) => getNote(q, nid));
    expect(full.items.map((i) => i.text)).toEqual(["Blood pressure 120/80.", "Tension headache."]);
    expect(full.facts.vital).toHaveLength(1);
    expect(full.intact).toBe(true); // a note signed before the upgrade still matches its signature
    const note = await inOrg(db, org, (q) => exportNote(q, user, nid));
    expect(textOf(note.docx)).toContain("Signed by Dr. Early Adopter, MD");
    const t = await inOrg(db, org, (q) => getTemplate(q, tid));
    expect([t.file_type, t.tokens]).toEqual(["docx", ["[Patient Name]", "[Assessment]"]]);
    const d = await inOrg(db, org, (q) => getDocument(q, did));
    expect(d.doc.status).toBe("approved");
    const out = await inOrg(db, org, (q) => exportDocument(q, user, did)); // the approval made before the upgrade still holds
    expect(textOf(out.file)).toContain("Assessment: Tension headache.");
    // Old rows took the defaults of the new columns, and nothing was lost.
    const v = (await db.q("SELECT transcript, transcript_kind, clinician_label, transcript_marks FROM visits WHERE id = $1", [vid]))[0];
    expect(v).toEqual({ transcript, transcript_kind: "conversation", clinician_label: null, transcript_marks: null });
    expect((await db.q("SELECT recording_policy, vocabulary, monthly_model_call_limit FROM orgs WHERE id = $1", [org]))[0]).toEqual({
      recording_policy: "never",
      vocabulary: "",
      monthly_model_call_limit: null,
    });
    expect((await db.q("SELECT count(*)::int AS n FROM audit_events WHERE org_id = $1 AND action = 'sign_note'", [org]))[0].n).toBe(1);
    await close();
  });
});
