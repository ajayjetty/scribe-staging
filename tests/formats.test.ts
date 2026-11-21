/** A note format an organisation builds for itself: it drafts, signs and fills letters like a built-in one. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { catalog, codeSourceLines } from "../server/codes";
import { parseFormat } from "../server/kinds";
import { getModel } from "../server/model";
import { amendNote, getNote, signNote, type User } from "../server/notes";
import { createDocument, getDocument, loadContext } from "../server/paperwork";

let w: World, server: Server, base: string, doc: User, staff: User;
beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

async function client(email: string) {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
  });
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  const csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
  return {
    get: (path: string) => fetch(base + path, { headers: { cookie }, redirect: "manual" }),
    post: (path: string, body: Record<string, string> = {}) =>
      fetch(base + path, {
        method: "POST",
        redirect: "manual",
        headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...body, _csrf: csrf }),
      }),
  };
}
const PT =
  "What the patient reports | history\nRange of motion and strength | exam\nAssessment | assessment\nGoals and plan of care | plan";

describe("checking a format an admin types", () => {
  it("reads one section per line and gives each a key", () => {
    expect(parseFormat(" Physical therapy re-check ", PT)).toEqual({
      label: "Physical therapy re-check",
      sections: [
        { key: "what_the_patient_reports", label: "What the patient reports", part: "history" },
        { key: "range_of_motion_and_strength", label: "Range of motion and strength", part: "exam" },
        { key: "assessment", label: "Assessment", part: "assessment" },
        { key: "goals_and_plan_of_care", label: "Goals and plan of care", part: "plan" },
      ],
    });
    expect(parseFormat("x", "Plan | plan\nPlan | plan\nHistory | history\nView | assessment").sections.map((s) => s.key)).toEqual([
      "plan",
      "plan_2",
      "history",
      "view",
    ]);
  });
  it("refuses a format with no name, a bad line, too few sections, or no history, assessment or plan", () => {
    expect(() => parseFormat("", PT)).toThrow(/Give the format a name/);
    expect(() => parseFormat("x", "Just a title\nPlan | plan")).toThrow(/not written as "Section name \| part"/);
    expect(() => parseFormat("x", "Notes | mood")).toThrow(/The part is one of: history, exam, assessment, plan/);
    expect(() => parseFormat("x", "Plan | plan")).toThrow(/between two and twelve/);
    expect(() => parseFormat("x", "History | history\nPlan | plan")).toThrow(/at least one assessment section/);
    expect(() => parseFormat("x", "Assessment | assessment\nPlan | plan")).toThrow(/at least one history section/);
  });
});

describe("an organisation's own format", () => {
  let formatId: number, noteId: number;
  it("is added by an admin only, and belongs to that organisation alone", async () => {
    const clinician = await client("clinician@harbor.demo"),
      admin = await client("admin@harbor.demo");
    expect((await clinician.post("/formats", { label: "x", sections: PT })).status).toBe(403);
    expect((await admin.post("/formats", { label: "Bad", sections: "Plan | plan" })).status).toBe(400);
    expect((await admin.post("/formats", { label: "Physical therapy re-check", sections: PT })).status).toBe(302);
    formatId = (await within(w, w.orgA, (q) => q("SELECT id FROM note_formats")))[0].id;
    expect(await within(w, w.orgB, (q) => q("SELECT 1 FROM note_formats"))).toHaveLength(0);
    expect(await (await clinician.get("/visits/2")).text()).toContain(
      `<option value="custom:${formatId}">Physical therapy re-check (yours)</option>`,
    );
    const other = await client("clinician@northgate.demo");
    const theirVisit = (await within(w, w.orgB, (q) => q("SELECT id FROM visits LIMIT 1")))[0].id;
    expect((await other.post(`/visits/${theirVisit}/draft`, { format: `custom:${formatId}` })).status).toBe(400); // not theirs to use
  });

  it("drafts with every line traced and placed in its own sections", async () => {
    const clinician = await client("clinician@harbor.demo");
    const vid = await visitId(w, w.orgA, "knee");
    expect((await clinician.post(`/visits/${vid}/draft`, { format: "custom:999999" })).status).toBe(400);
    expect((await clinician.post(`/visits/${vid}/draft`, { format: "made_up" })).status).toBe(400);
    const r = await clinician.post(`/visits/${vid}/draft`, { format: `custom:${formatId}` });
    expect(decodeURIComponent(r.headers.get("location")!)).toContain("Every line was found in the transcript.");
    noteId = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    const full = await within(w, w.orgA, (q) => getNote(q, noteId));
    expect(full.note.format).toBe(`custom:${formatId}`);
    expect(full.note.format_def.label).toBe("Physical therapy re-check");
    const count = (k: string): number => full.items.filter((i) => i.section === k).length;
    expect([
      count("what_the_patient_reports"),
      count("range_of_motion_and_strength"),
      count("assessment"),
      count("goals_and_plan_of_care"),
    ]).toEqual([4, 4, 1, 4]);
    const html = await (await clinician.get(`/visits/${vid}`)).text();
    expect(html).toContain("Physical therapy re-check note");
    expect(html).toContain("Goals and plan of care");
    expect(await (await clinician.get(`/notes/${noteId}/print`)).text()).toContain("<h2>Range of motion and strength</h2>");
  });

  it("signs, fills a letter, suggests codes and takes a correction like any other format, and keeps its format after the format is removed", async () => {
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    const tid = (await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter'")))[0].id;
    const did = await within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tid));
    const d = await within(w, w.orgA, (q) => getDocument(q, did));
    expect(d.check.readyToApprove).toBe(true);
    const by = Object.fromEntries(d.fields.map((f) => [f.token, f.value]));
    expect(by["[History]"]).toContain("Right knee pain for about six weeks");
    expect(by["[Exam Findings]"]).toContain("Tender along the inner joint line.");
    expect(by["[Assessment]"]).toContain("Right knee pain with mechanical symptoms.");
    const full = await within(w, w.orgA, (q) => getNote(q, noteId));
    expect(
      (
        await getModel().codes(
          codeSourceLines(full).map((l) => l.text),
          catalog(),
        )
      ).map((p) => p.code),
    ).toEqual(["M25.561"]);

    const admin = await client("admin@harbor.demo");
    expect((await admin.post(`/formats/${formatId}/remove`)).status).toBe(302);
    const clinician = await client("clinician@harbor.demo");
    const vid = full.note.visit_id;
    expect(await (await clinician.get(`/visits/${vid}`)).text()).not.toContain(`value="custom:${formatId}"`);
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, noteId));
    const corrected = await within(w, w.orgA, (q) => getNote(q, next));
    expect(corrected.note.format_def.sections).toHaveLength(4);
    expect(await (await clinician.get(`/visits/${vid}`)).text()).toContain("Goals and plan of care");
    const sore = await visitId(w, w.orgA, "Sore throat");
    expect((await clinician.post(`/visits/${sore}/draft`, { format: `custom:${formatId}` })).status).toBe(400); // removed: no new notes in it
  });

  it("the database refuses a custom format with no definition, and a definition on a built-in format", async () => {
    const vid = await visitId(w, w.orgA, "Diabetes");
    await expect(
      within(w, w.orgA, (q) =>
        q("INSERT INTO notes (org_id, visit_id, format, version, drafted_by) VALUES ($1,$2,'custom:1',1,'t')", [w.orgA, vid]),
      ),
    ).rejects.toThrow(/notes_format_def_check/);
    await expect(
      within(w, w.orgA, (q) =>
        q(`INSERT INTO notes (org_id, visit_id, format, format_def, version, drafted_by) VALUES ($1,$2,'soap','{}'::jsonb,1,'t')`, [
          w.orgA,
          vid,
        ]),
      ),
    ).rejects.toThrow(/notes_format_def_check/);
    await expect(
      within(w, w.orgA, (q) =>
        q("INSERT INTO notes (org_id, visit_id, format, version, drafted_by) VALUES ($1,$2,'anything',1,'t')", [w.orgA, vid]),
      ),
    ).rejects.toThrow(/notes_format_check/);
  });
});
