/**
 * E5: WHAT A MODEL WRITES IS DATA, EVERYWHERE IT GOES.
 *
 * A model's answer is text from outside. This feeds one draft full of markup, SQL, Word markup and template
 * blanks through every place a draft goes (the database, the visit page, the print view, the exported Word
 * note, a filled letter, the audit trail) and checks that each place keeps it as the same plain text.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { textOf } from "../server/engine/docx";
import { parseKind, VISIT_TYPES } from "../server/kinds";
import { llmModel } from "../server/model/llm";
import { exportNote, getNote, signNote, storeDraft, type User } from "../server/notes";
import { approveDocument, createDocument, editField, exportDocument, getDocument, loadContext } from "../server/paperwork";
import { createVisit, getVisit } from "../server/visits";

const SCRIPT = `<script>alert("x")</script>`;
const SQL = `'); DROP TABLE notes; --`;
const WORD = `</w:t></w:r></w:p><w:p><w:r><w:t>injected paragraph`;
const BLANK = `[Patient Name] {{patient}} \${process.env.SESSION_SECRET}`;
const AMP = `Tom & Jerry <b>bold</b> "quoted" 'single'`;
const ALL = [SCRIPT, WORD, SQL, BLANK, AMP]; // in the order the note carries them: subjective, objective, assessment, plan, plan

const TRANSCRIPT = [
  "Clinician: What brings you in today?",
  "Patient: My chest feels tight when I climb stairs.",
  "Clinician: I hear a murmur. I am referring you to cardiology.",
  "Clinician: Take aspirin 81 mg once a day.",
].join("\n");

let w: World, server: Server, base: string, doc: User, noteId: number, vid: number;
beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  const patient = (await within(w, w.orgA, (q) => q("SELECT id FROM patients ORDER BY id LIMIT 1")))[0].id as number;
  const cols = parseKind("visit", {
    patientId: patient,
    clinicianId: doc.id,
    visitDate: "2026-11-20",
    visitType: VISIT_TYPES[0],
    reason: `Chest tightness ${SCRIPT}`,
    transcript: TRANSCRIPT,
  });
  vid = await within(w, w.orgA, (q) => createVisit(q, { orgId: w.orgA, cols, source: "typed", createdBy: doc.id }));
  // A model that answers in the right shape, with real source words, and hostile text in every free field.
  const hostile = llmModel("hostile-made-up", false, async (_system, _user, schema) =>
    schema.parse({
      items: [
        { section: "subjective", text: SCRIPT, quote: "My chest feels tight when I climb stairs." },
        { section: "objective", text: WORD, quote: "I hear a murmur." },
        { section: "assessment", text: SQL, quote: "I hear a murmur." },
        { section: "plan", text: BLANK, quote: "I am referring you to cardiology." },
        { section: "plan", text: AMP, quote: "Take aspirin 81 mg once a day." },
      ],
      medications: [
        {
          name: `aspirin ${SCRIPT}`,
          doseValue: 81,
          doseUnit: "mg",
          newDoseValue: null,
          newDoseUnit: null,
          newDoseQuote: null,
          route: "oral",
          frequency: SQL,
          quote: "Take aspirin 81 mg once a day.",
        },
      ],
      vitals: [],
      problems: [{ description: WORD, quote: "I hear a murmur." }],
      planItems: [{ kind: "referral", description: BLANK, target: `cardiology ${SCRIPT}`, quote: "I am referring you to cardiology." }],
    }),
  );
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  const draft = await hostile.draft(visit.transcript, "soap");
  noteId = (await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, hostile.name))).noteId;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

async function page(path: string): Promise<string> {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: doc.email, password: DEMO_PASSWORD }),
  });
  const res = await fetch(base + path, { headers: { cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] }, redirect: "manual" });
  expect(res.status, path).toBe(200);
  return res.text();
}

/** No hostile markup arrived as markup, and each hostile text is on the page as escaped text. */
function expectEscaped(html: string, where: string): void {
  expect(html, where).not.toContain("<script>alert(");
  expect(html, where).not.toContain("<b>bold</b>");
  expect(html, where).not.toContain("</w:t></w:r>");
  expect(html, where).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  expect(html, where).toContain("Tom &amp; Jerry &lt;b&gt;bold&lt;/b&gt;");
}

describe("a model's answer full of markup, SQL, Word markup and template blanks", () => {
  it("is stored as the same text, character for character, and every table is still there", async () => {
    const full = await within(w, w.orgA, (q) => getNote(q, noteId));
    expect(full.items.map((i) => i.text)).toEqual(ALL);
    expect(full.items.every((i) => i.source === "transcript")).toBe(true);
    expect(full.facts.medication[0]).toMatchObject({ name: `aspirin ${SCRIPT}`, frequency: SQL });
    expect(full.facts.problem[0].description).toBe(WORD);
    expect(full.facts.planItem[0]).toMatchObject({ description: BLANK, target: `cardiology ${SCRIPT}` });
    expect((await within(w, w.orgA, (q) => q("SELECT count(*)::int AS n FROM notes")))[0].n).toBeGreaterThan(0);
  });

  it("is shown on the visit page and the print view as text, never as markup", async () => {
    expectEscaped(await page(`/visits/${vid}`), "visit page");
    expectEscaped(await page(`/notes/${noteId}/print`), "print view");
    expectEscaped(await page(`/notes/${noteId}/changes`), "what changed");
  });

  it("goes into the exported Word note as text: the file opens and reads back the same words", async () => {
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    const { docx } = await within(w, w.orgA, (q) => exportNote(q, doc, noteId));
    const text = textOf(docx);
    for (const h of ALL) expect(text, h).toContain(h);
    expect(text).not.toContain("Casey Brook (demo) {{patient}}"); // the blank in a model's line was not filled in
  });

  it("goes into a filled letter as text: a blank written inside a model's line is not filled, and the letter reads back the same words", async () => {
    const templateId = (
      await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1"))
    )[0].id;
    const ctx = await within(w, w.orgA, (q) => loadContext(q, noteId));
    const docId = await within(w, w.orgA, (q) => createDocument(q, doc, ctx, templateId));
    let d = await within(w, w.orgA, (q) => getDocument(q, docId));
    const carried = d.fields.filter((f) => ALL.some((h) => String(f.value ?? "").includes(h)));
    expect(carried.length).toBeGreaterThan(0); // the hostile lines did reach the letter's blanks
    // A person types into one blank as well: what a person types is data too.
    const history = d.fields.find((f) => f.token === "[History]")!;
    await within(w, w.orgA, (q) => editField(q, doc, history.id, AMP));
    expectEscaped(await page(`/documents/${docId}`), "document page");
    await within(w, w.orgA, (q) => approveDocument(q, doc, docId, true));
    const out = await within(w, w.orgA, (q) => exportDocument(q, doc, docId));
    const text = textOf(out.file);
    d = await within(w, w.orgA, (q) => getDocument(q, docId));
    for (const f of d.fields) expect(text, f.token).toContain(String(f.value));
    expect(text).toContain("[Patient Name] {{patient}}"); // still the model's own characters
  });

  it("is in the audit trail as text, and the audit page shows it as text", async () => {
    const admin = await w.user(w.orgA, "admin");
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: admin.email, password: DEMO_PASSWORD }),
    });
    const res = await fetch(`${base}/audit`, { headers: { cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] } });
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(html).not.toContain("<script>alert(");
    expect(html).not.toContain("<b>bold</b>");
  });
});
