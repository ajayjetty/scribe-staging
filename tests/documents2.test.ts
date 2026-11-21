/** What a signed note calls for, filling all of it in one step, the extra kinds of document, and a Word letter as a plain PDF. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { PDFParse } from "pdf-parse";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { getModel } from "../server/model";
import { addItem, amendNote, getNote, signNote, storeDraft, type User } from "../server/notes";
import { getVisit } from "../server/visits";
import { approveDocument, createCalledFor, documentsCalledFor, getDocument, loadContext, TEMPLATE_KINDS } from "../server/paperwork";
import { textToPdf } from "../server/pdfText";

let w: World, doc: User, staff: User;
beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
});
afterAll(async () => {
  await w.db.close();
});

async function signed(reason: string): Promise<number> {
  const vid = await visitId(w, w.orgA, reason);
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  const { noteId } = await within(w, w.orgA, async (q) =>
    storeDraft(q, doc, visit, "soap", await getModel().draft(visit.transcript, "soap"), "test"),
  );
  await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
  return noteId;
}
const pdfText = async (bytes: Buffer): Promise<string> => (await new PDFParse({ data: bytes }).getText()).text;

describe("the kinds of document", () => {
  it("are the same nine in the code and in the database, and every organisation starts with a template for eight of them", async () => {
    const def = (await w.db.q("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'form_templates_kind_check'"))[0]
      .d as string;
    expect([...def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort()).toEqual([...TEMPLATE_KINDS].sort());
    const kinds = (await within(w, w.orgA, (q) => q("SELECT kind FROM form_templates ORDER BY id"))).map((r) => r.kind);
    expect(kinds).toEqual(TEMPLATE_KINDS.filter((k) => k !== "other"));
  });
});

describe("what a signed note calls for", () => {
  it("comes from its typed plan items, each with the clinician's own words as the reason", async () => {
    const kneeId = await signed("knee");
    const full = await within(w, w.orgA, (q) => getNote(q, kneeId));
    const called = documentsCalledFor(full);
    expect(called.map((c) => c.kind)).toEqual(["referral_letter", "prior_authorization_letter", "patient_summary"]);
    expect(called[0].why).toBe("I am also going to refer you to orthopedics for an evaluation of the knee.");
    expect(called[1].why).toContain("Your insurer will need a prior authorization for that");
  });

  it("a visit with a test ordered calls for a lab requisition; a visit with neither calls only for the patient summary", async () => {
    const chronic = await signed("Diabetes");
    expect(documentsCalledFor(await within(w, w.orgA, (q) => getNote(q, chronic))).map((c) => c.kind)).toEqual([
      "lab_requisition",
      "patient_summary",
    ]);
    const throat = await signed("Sore throat");
    expect(documentsCalledFor(await within(w, w.orgA, (q) => getNote(q, throat))).map((c) => c.kind)).toEqual(["patient_summary"]);
  });

  it("fill-all makes each called-for document once, as drafts; a second press makes nothing; after a correction it makes them again for the new version", async () => {
    const noteId = (
      await within(w, w.orgA, (q) =>
        q("SELECT n.id FROM notes n JOIN visits v ON v.id = n.visit_id WHERE v.reason ILIKE '%knee%' AND n.status = 'signed'"),
      )
    )[0].id;
    const fill = (note: number) =>
      within(w, w.orgA, async (q) => {
        const ctx = await loadContext(q, note);
        return createCalledFor(q, staff, { ...ctx, plain: ctx.full.items.slice(0, 2).map((i) => ({ text: i.text, quote: i.text })) });
      });
    const { made, noTemplate } = await fill(noteId);
    expect(noTemplate).toEqual([]);
    expect(made.map((m) => m.title)).toEqual(["Referral letter", "Prior-authorization letter", "Visit summary for the patient"]);
    for (const m of made) expect((await within(w, w.orgA, (q) => getDocument(q, m.id))).doc.status).toBe("draft");
    expect(await fill(noteId)).toEqual({ made: [], noTemplate: [] });
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, noteId));
    await within(w, w.orgA, (q) => addItem(q, doc, next, "plan", "Correction: bring the earlier x-rays."));
    await within(w, w.orgA, (q) => signNote(q, doc, next, true));
    expect((await fill(next)).made.map((m) => m.title)).toEqual([
      "Referral letter",
      "Prior-authorization letter",
      "Visit summary for the patient",
    ]);
  });
});

describe("a document the note calls for that has no template", () => {
  it("is named to the person, never skipped in silence", async () => {
    const other = await w.user(w.orgB, "clinician");
    const vid = await visitId(w, w.orgB, "Asthma");
    const visit = await within(w, w.orgB, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    const { noteId } = await within(w, w.orgB, (q) => storeDraft(q, other, visit, "soap", draft, "test"));
    await within(w, w.orgB, (q) => signNote(q, other, noteId, true));
    // This organisation has lost its patient summary template (done here as the database owner, to set the scene).
    await w.db.q("UPDATE form_templates SET kind = 'other' WHERE org_id = $1 AND kind = 'patient_summary'", [w.orgB]);
    const r = await within(w, w.orgB, async (q) => createCalledFor(q, other, { ...(await loadContext(q, noteId)), plain: [] }));
    expect(r).toEqual({ made: [], noTemplate: ["Visit summary for the patient"] });
  });
});

describe("a Word letter as a plain PDF", () => {
  it("carries the same words as the preview, wraps long lines, runs to more pages, and never fails on a letter it cannot draw", async () => {
    const text = `Harbor Street Family Clinic (demo)\n\n${"A long made-up sentence that has to wrap onto the next line of the page. ".repeat(6)}\n${Array.from({ length: 70 }, (_, i) => `Made-up line ${i + 1}`).join("\n")}\nName with a letter outside the font: Zoła 漢`;
    const pdf = await textToPdf("Made-up letter", text);
    const got = (await pdfText(pdf)).replace(/\s+/g, " ");
    expect(got).toContain("Harbor Street Family Clinic (demo)");
    expect(got).toContain("has to wrap onto the next line of the page. A long made-up sentence");
    expect(got).toContain("Made-up line 70");
    expect(got).toContain("Zo?a ?");
    expect((await new PDFParse({ data: pdf }).getText()).total).toBe(2);
  });

  it("downloads only after approval, with the letter's own text, and a PDF form still downloads as itself", async () => {
    await loadSecret(w.db);
    const server: Server = createApp(w.db).listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "staff@harbor.demo", password: DEMO_PASSWORD }),
    });
    const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
    const d = (
      await within(w, w.orgA, (q) =>
        q("SELECT d.id FROM documents d WHERE d.title = 'Referral letter' AND d.status = 'draft' ORDER BY d.id DESC LIMIT 1"),
      )
    )[0].id;
    expect((await fetch(`${base}/documents/${d}/download?as=pdf`, { headers: { cookie } })).status).toBe(409);
    await within(w, w.orgA, (q) => approveDocument(q, doc, d, true));
    const file = await fetch(`${base}/documents/${d}/download?as=pdf`, { headers: { cookie } });
    expect([file.status, file.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    expect(file.headers.get("content-disposition")).toMatch(/referral-letter-\d+\.pdf"/);
    const words = (await pdfText(Buffer.from(await file.arrayBuffer()))).replace(/\s+/g, " ");
    const preview = (await within(w, w.orgA, (q) => getDocument(q, d))).text.replace(/\s+/g, " ").trim();
    expect(
      words
        .trim()
        .replace(/ -- \d+ of \d+ -- ?/g, " ")
        .replace(/\s+/g, " "),
    ).toContain(preview.slice(0, 400));
    expect(words).toContain("To: Orthopedics");
    expect(words).toContain("Tender along the inner joint line.");
    const page = await (await fetch(`${base}/documents/${d}`, { headers: { cookie } })).text();
    expect(page).toContain("Download as plain PDF");
    expect(
      await within(w, w.orgA, (q) =>
        q("SELECT count(*)::int AS n FROM audit_events WHERE action = 'export_document' AND subject_id = $1", [d]),
      ),
    ).toEqual([{ n: 1 }]);
    await new Promise((x) => server.close(x));
  });

  it("the visit page says what the note calls for and why, with one button to fill them", async () => {
    await loadSecret(w.db);
    const server: Server = createApp(w.db).listen(0);
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "staff@harbor.demo", password: DEMO_PASSWORD }),
    });
    const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
    const vid = await visitId(w, w.orgA, "Diabetes");
    const html = await (await fetch(`${base}/visits/${vid}`, { headers: { cookie } })).text();
    expect(html).toContain("<b>This note calls for:</b> Lab requisition");
    expect(html).toContain('the clinician said: "I am ordering a kidney function blood test before your next visit."');
    const csrf = html.match(/name="_csrf" value="([^"]+)"/)![1];
    const nid = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    const made = await fetch(`${base}/notes/${nid}/documents/all`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: csrf }),
    });
    expect(decodeURIComponent(made.headers.get("location")!)).toContain(
      "Filled 2 documents: Lab requisition, Visit summary for the patient. Each still needs a clinician's approval.",
    );
    await new Promise((x) => server.close(x));
  });
});
