/** The larger made-up clinic, the print view, and a signed note as a Word file. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { LARGE_ORG, LARGE_PATIENTS, LARGE_VISITS_EACH, seedLarge } from "../server/demo/seedLarge";
import { textOf } from "../server/engine/docx";
import { getModel } from "../server/model";
import { editItem, exportNote, getNote, signNote, storeDraft, type User } from "../server/notes";
import { getVisit } from "../server/visits";

let w: World, server: Server, base: string, doc: User, staff: User, admin: User;
beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  admin = await w.user(w.orgA, "admin");
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

async function page(email: string, path: string): Promise<Response> {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
  });
  return fetch(base + path, { headers: { cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] }, redirect: "manual" });
}

describe("the larger made-up clinic", () => {
  it("adds 30 patients and 90 visits once, behind its own wall, and every visit's recorded draft traces to its transcript", async () => {
    expect(await seedLarge(w.db)).toBe(true);
    expect(await seedLarge(w.db)).toBe(false);
    const org = (await w.db.q("SELECT id FROM orgs WHERE name = $1", [LARGE_ORG]))[0].id as number;
    const who = await w.user(org, "clinician");
    const counts = await within(w, org, async (q) => ({
      patients: (await q("SELECT count(*)::int AS n FROM patients"))[0].n,
      visits: await q("SELECT id FROM visits ORDER BY id"),
      demoNames: (await q("SELECT count(*)::int AS n FROM patients WHERE family_name LIKE '%(demo)'"))[0].n,
      spread: (await q("SELECT (max(visit_date) - min(visit_date))::int AS days FROM visits"))[0].days,
    }));
    expect(counts.patients).toBe(LARGE_PATIENTS);
    expect(counts.demoNames).toBe(30);
    expect(counts.visits).toHaveLength(LARGE_PATIENTS * LARGE_VISITS_EACH);
    expect(counts.spread).toBeGreaterThan(300);
    expect((await within(w, w.orgA, (q) => q("SELECT count(*)::int AS n FROM patients")))[0].n).toBe(3);
    for (const v of counts.visits) {
      const visit = await within(w, org, (q) => getVisit(q, v.id));
      const r = await within(w, org, async (q) =>
        storeDraft(q, who, visit, "progress", await getModel().draft(visit.transcript, "progress"), "test"),
      );
      expect(r).toMatchObject({ untraced: 0, leftOut: 0 });
    }
  });
});

describe("a note on paper and as a file", () => {
  let noteId: number;
  it("the print view of a draft says DRAFT in large letters and has no controls", async () => {
    const vid = await visitId(w, w.orgA, "knee");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    noteId = (
      await within(w, w.orgA, async (q) => storeDraft(q, doc, visit, "soap", await getModel().draft(visit.transcript, "soap"), "test"))
    ).noteId;
    const html = await (await page("clinician@harbor.demo", `/notes/${noteId}/print`)).text();
    expect(html).toContain("DRAFT. NOT SIGNED. NOT PART OF THE RECORD.");
    expect(html).not.toContain("Signed by");
    for (const control of ["<form", "<button", "<textarea", "<input", "<nav", "<script"]) expect(html, control).not.toContain(control);
  });

  it("a draft cannot be exported as a file, by anyone", async () => {
    await expect(within(w, w.orgA, (q) => exportNote(q, doc, noteId))).rejects.toThrow(/not signed cannot be exported/);
    expect((await page("clinician@harbor.demo", `/notes/${noteId}/download`)).status).toBe(409);
  });

  it("the signed note prints with its signature block, and exports as a Word file that carries the signature and every line's source", async () => {
    const first = (await within(w, w.orgA, (q) => getNote(q, noteId))).items[0];
    await within(w, w.orgA, (q) => editItem(q, doc, first.id, "Right knee pain for six weeks after a twist on a ladder."));
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    const html = await (await page("staff@harbor.demo", `/notes/${noteId}/print`)).text();
    expect(html).toContain("<b>Signed by Dr. Robin Vale, MD</b>");
    expect(html).not.toContain("DRAFT");
    expect(html).toContain("Casey Brook (demo)");
    expect(html).toContain("The clinician reviews and signs every note.");
    for (const control of ["<form", "<button", "<textarea", "<input", "<nav"]) expect(html, control).not.toContain(control);

    await expect(within(w, w.orgA, (q) => exportNote(q, admin, noteId))).rejects.toThrow(/may not export notes/);
    const file = await page("staff@harbor.demo", `/notes/${noteId}/download`);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-disposition")).toMatch(/attachment; filename="note-hs-0002-\d{4}-\d{2}-\d{2}-v1\.docx"/);
    const text = textOf(Buffer.from(await file.arrayBuffer()));
    expect(text).toContain("Harbor Street Family Clinic (demo)");
    expect(text).toContain("SOAP note, version 1");
    expect(text).toMatch(/Signed by Dr\. Robin Vale, MD on \d{4}-\d{2}-\d{2}/);
    expect(text).toContain("Where each line came from");
    expect(text).toContain('Tender along the inner joint line.  [from the transcript: "It is tender along the inner joint line."]');
    expect(text).toContain("Right knee pain for six weeks after a twist on a ladder.  [typed or edited by Dr. Robin Vale]");
    expect(text).toContain("naproxen, 500 mg, oral, twice a day");
    const audit = (
      await within(w, w.orgA, (q) => q("SELECT action, user_id FROM audit_events WHERE action IN ('export_note','print_note') ORDER BY id"))
    ).map((a) => [a.action, a.user_id]);
    expect(audit).toEqual([
      ["print_note", doc.id],
      ["print_note", staff.id],
      ["export_note", staff.id],
    ]);
  });

  it("another organisation gets 'not found' for both", async () => {
    expect((await page("clinician@northgate.demo", `/notes/${noteId}/print`)).status).toBe(404);
    expect((await page("clinician@northgate.demo", `/notes/${noteId}/download`)).status).toBe(404);
  });
});
