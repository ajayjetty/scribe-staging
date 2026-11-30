/**
 * B6: EVERY REFUSAL IS TRIGGERED AND ITS WORDS CHECKED. Each case below really causes the failure, through the
 * function or over HTTP, and checks the sentence the person is given. `npm run check:refusals` fails if the
 * code gains a refusal that no test names.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { PDFDocument } from "pdf-lib";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { decideCode, storeSuggestions } from "../server/codes";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { makeDocx } from "../server/docxBuild";
import { parseFormat } from "../server/kinds";
import { getModel } from "../server/model";
import { addFact, addItem, amendNote, editFact, editItem, getNote, signNote, storeDraft, type User } from "../server/notes";
import {
  addTemplate,
  approveDocument,
  createDocument,
  editField,
  exportDocument,
  getDocument,
  getTemplate,
  loadContext,
  mapTemplate,
  type TemplateKind,
} from "../server/paperwork";
import { standinTranscriber } from "../server/transcribe";
import { editVisit, getVisit } from "../server/visits";

let w: World, server: Server, base: string, doc: User, staff: User, admin: User;
let draftId: number, draftVisit: number, signedId: number, signedVisit: number, templateId: number;
const sessions: Record<string, { cookie: string; csrf: string }> = {};
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const refuses = (fn: () => Promise<unknown>, sentence: string) => expect(fn()).rejects.toThrow(sentence);

async function draftOf(reason: string): Promise<{ visit: number; note: number }> {
  const visit = await visitId(w, w.orgA, reason);
  const v = await inA((q) => getVisit(q, visit));
  const d = await getModel().draft(v.transcript, "soap");
  const { noteId } = await inA((q) => storeDraft(q, doc, v, "soap", d, "test"));
  return { visit, note: noteId };
}
const html = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
async function page(who: string, path: string, body?: Record<string, string>): Promise<string> {
  const s = sessions[who];
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    redirect: "manual",
    headers: { cookie: s.cookie, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    ...(body ? { body: new URLSearchParams({ ...body, _csrf: s.csrf }) } : {}),
  });
  return r.text();
}

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  [doc, staff, admin] = await Promise.all([w.user(w.orgA, "clinician"), w.user(w.orgA, "staff"), w.user(w.orgA, "admin")]);
  for (const email of [doc.email, admin.email]) {
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
    });
    const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
    const csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
    sessions[email] = { cookie, csrf };
  }
  const a = await draftOf("Sore throat");
  draftVisit = a.visit;
  draftId = a.note;
  const b = await draftOf("knee");
  signedVisit = b.visit;
  signedId = b.note;
  await inA((q) => signNote(q, doc, signedId, true));
  templateId = (await inA((q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1")))[0].id;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

describe("refusals on a note", () => {
  it("each says what is wrong", async () => {
    const item = (await inA((q) => getNote(q, draftId))).items[0].id as number;
    await refuses(() => inA((q) => editItem(q, staff, item, "x")), "Only a clinician can change a note.");
    await refuses(() => inA((q) => editItem(q, doc, 999999, "x")), "That line was not found.");
    await refuses(() => inA((q) => editItem(q, doc, item, "  ")), "A line cannot be empty. Remove it instead.");
    await refuses(() => inA((q) => addItem(q, doc, draftId, "no_such", "x")), "That section is not part of this note format.");
    await refuses(() => inA((q) => addItem(q, doc, draftId, "subjective", "  ")), "Type the line to add.");
    await refuses(() => inA((q) => editFact(q, doc, "medication", 999999, {})), "That entry was not found.");
    await refuses(() => inA((q) => getNote(q, 999999)), "That note was not found.");
    await refuses(() => inA((q) => amendNote(q, doc, draftId)), "Only the current signed note can be corrected.");
    await refuses(
      () => inA((q) => addFact(q, doc, signedId, "problem", { description: "x" })),
      "A signed note cannot be changed. Make a correction as a new version.",
    );
    await refuses(() => inA((q) => signNote(q, doc, signedId, true)), "This note is already signed.");
    await refuses(() => getModel().draft("Words nobody recorded.", "soap"), "this transcript");
  });

  it("an empty note cannot be signed, and only one correction can be open", async () => {
    const vid = await visitId(w, w.orgA, "Diabetes");
    const v = await inA((q) => getVisit(q, vid));
    const { noteId } = await inA((q) =>
      storeDraft(q, doc, v, "soap", { items: [], medications: [], vitals: [], problems: [], planItems: [] }, "test"),
    );
    await refuses(() => inA((q) => signNote(q, doc, noteId, true)), "An empty note cannot be signed.");
  });
});

describe("refusals on a visit", () => {
  it("each says what is wrong", async () => {
    const v = await inA((q) => getVisit(q, draftVisit));
    const input = { clinicianId: doc.id, visitDate: "2026-11-20", visitType: "office", reason: "x", transcript: v.transcript };
    await refuses(() => inA((q) => editVisit(q, admin, draftVisit, input)), "You may not do this.");
    await refuses(
      () => inA((q) => editVisit(q, doc, signedVisit, input)),
      "This visit has a signed note. Its details can no longer be changed.",
    );
    await refuses(
      () => inA((q) => editVisit(q, doc, draftVisit, { ...input, transcript: "Different words." })),
      "The transcript cannot be changed once a note has been drafted from it. Its lines point at places in the transcript.",
    );
    await refuses(() => inA((q) => editVisit(q, doc, draftVisit, { ...input, clinicianId: staff.id })), "Pick a clinician for the visit.");
    await refuses(
      () => standinTranscriber().transcribe(Buffer.from("x"), "a.wav"),
      "The stand-in transcriber cannot hear. It only knows the made-up demo recordings. Set a transcriber in .env (TRANSCRIBE_PROVIDER), or paste the transcript.",
    );
  });
});

describe("refusals on templates and formats", () => {
  it("each says what is wrong", async () => {
    const good = makeDocx([{ text: "Dear [Patient Name]" }]);
    const kind: TemplateKind = "referral_letter";
    await refuses(() => inA((q) => addTemplate(q, staff, "x", kind, good)), "Only an admin can add templates.");
    await refuses(() => inA((q) => addTemplate(q, admin, "  ", kind, good)), "Give the template a name.");
    await refuses(() => inA((q) => addTemplate(q, admin, "x", "nope" as TemplateKind, good)), "Pick what kind of document this is.");
    await refuses(
      () => inA((q) => addTemplate(q, admin, "x", kind, Buffer.from("not a file"))),
      "That file could not be read as a Word (.docx) file or a PDF form.",
    );
    await refuses(
      () => inA((q) => addTemplate(q, admin, "x", kind, makeDocx([{ text: "no blanks here" }]))),
      "No blanks were found in that file. Write each blank in square brackets, like [Patient Name], or as a line of underscores.",
    );
    await refuses(
      () => inA((q) => addTemplate(q, admin, "x", kind, Buffer.from("%PDF-1.7 broken"))),
      "That PDF could not be read. It may be damaged or protected.",
    );
    const flat = await PDFDocument.create();
    flat.addPage();
    const bytes = Buffer.from(await flat.save());
    await refuses(
      () => inA((q) => addTemplate(q, admin, "x", kind, bytes)),
      "That PDF has no text fields to fill. It needs to be a fillable form.",
    );
    await refuses(() => inA((q) => mapTemplate(q, staff, templateId, {})), "Only an admin can change templates.");
    await refuses(() => inA((q) => getTemplate(q, 999999)), "That template was not found.");
    expect(() => parseFormat("", "")).toThrow("Give the format a name of up to 80 characters.");
    expect(() => parseFormat("x", "One | history")).toThrow("A format has between two and twelve sections.");
    expect(() => parseFormat("x", "One | history\nTwo | history")).toThrow("A format needs at least one");
  });
});

describe("refusals on documents and codes", () => {
  it("each says what is wrong", async () => {
    const draftCtx = await inA((q) => loadContext(q, draftId));
    await refuses(
      () => inA((q) => createDocument(q, doc, draftCtx, templateId)),
      "A document can only be made from the current signed note.",
    );
    await refuses(() => inA((q) => storeSuggestions(q, doc, draftCtx.full, [])), "Codes are suggested from a signed note only.");
    await refuses(() => inA((q) => decideCode(q, doc, 999999, "accepted")), "That suggestion was not found.");
    await refuses(() => inA((q) => getDocument(q, 999999)), "That document was not found.");
    await refuses(() => inA((q) => editField(q, doc, 999999, "x")), "That blank was not found.");

    const ctx = await inA((q) => loadContext(q, signedId));
    const id = await inA((q) => createDocument(q, doc, ctx, templateId));
    for (const f of (await inA((q) => getDocument(q, id))).fields.filter((x) => !x.value || x.source === "untraced"))
      await inA((q) => editField(q, doc, f.id, "Typed by a person"));
    const otherTemplate = (await inA((q) => q("SELECT id FROM form_templates WHERE kind = 'lab_requisition' ORDER BY id LIMIT 1")))[0]
      .id as number;
    const stale = await inA((q) => createDocument(q, doc, ctx, otherTemplate));
    for (const f of (await inA((q) => getDocument(q, stale))).fields.filter((x) => !x.value || x.source === "untraced"))
      await inA((q) => editField(q, doc, f.id, "Typed by a person"));
    await inA((q) => approveDocument(q, doc, id, true));
    await refuses(() => inA((q) => approveDocument(q, doc, id, true)), "This document is already approved.");
    const field = (await inA((q) => getDocument(q, id))).fields[0].id as number;
    await refuses(() => inA((q) => editField(q, doc, field, "x")), "An approved document cannot be changed.");

    // A correction signed afterwards leaves the unapproved document behind.
    const next = await inA((q) => amendNote(q, doc, signedId));
    await refuses(() => inA((q) => amendNote(q, doc, signedId)), "A correction is already in draft for this visit.");
    await inA((q) => signNote(q, doc, next, true));
    await refuses(
      () => inA((q) => approveDocument(q, doc, stale, true)),
      "The note was corrected after this document was made. Make the document again from the current signed note.",
    );
  });
});

describe("an approved document changed behind the app's back", () => {
  it("is refused at export, whichever way it was changed", async () => {
    const current = (await inA((q) => q("SELECT id FROM notes WHERE visit_id = $1 AND status = 'signed'", [signedVisit])))[0].id as number;
    const ctx = await inA((q) => loadContext(q, current));
    const id = await inA((q) => createDocument(q, doc, ctx, templateId));
    for (const x of (await inA((q) => getDocument(q, id))).fields.filter((y) => !y.value || y.source === "untraced"))
      await inA((q) => editField(q, doc, x.id, "Typed by a person"));
    await inA((q) => approveDocument(q, doc, id, true));
    // Only the database owner's login can do this: the guards are switched off to stage the tampering.
    await w.db.exec("ALTER TABLE document_fields DISABLE TRIGGER USER");
    await w.db.q(
      "UPDATE document_fields SET value = 'Changed behind the app' WHERE id = (SELECT min(id) FROM document_fields WHERE document_id = $1)",
      [id],
    );
    await w.db.exec("ALTER TABLE document_fields ENABLE TRIGGER USER");
    await refuses(
      () => inA((q) => exportDocument(q, doc, id)),
      "This document no longer matches what was approved. It cannot be exported.",
    );

    const old = (
      await inA((q) => q("SELECT d.id FROM documents d JOIN notes n ON n.id = d.note_id WHERE n.status = 'replaced' ORDER BY d.id LIMIT 1"))
    )[0].id as number;
    await w.db.exec("ALTER TABLE documents DISABLE TRIGGER USER");
    await w.db.q("UPDATE documents SET status = 'approved' WHERE id = $1", [old]);
    await w.db.exec("ALTER TABLE documents ENABLE TRIGGER USER");
    await refuses(
      () => inA((q) => exportDocument(q, doc, old)),
      "The note was corrected after this document was approved. It cannot be exported.",
    );
  });
});

describe("refusals over HTTP", () => {
  const says = async (who: () => string, path: string, body: Record<string, string> | undefined, sentence: string) =>
    expect(await page(who(), path, body), sentence).toContain(html(sentence));
  const a = () => admin.email,
    c = () => doc.email;

  it("each page shows the sentence", async () => {
    const person = { name: "Made Up", email: "made.up@example.test", role: "staff", password: "a-long-made-up-password" };
    await says(a, "/templates", { name: "x" }, "Choose a Word (.docx) file or a PDF form.");
    await says(a, "/team", { ...person, name: "" }, "A name and an email address are needed.");
    await says(a, "/team", { ...person, role: "owner" }, "Pick a role.");
    await says(a, "/team", { ...person, password: "short" }, "The password needs at least");
    await says(a, "/team", { ...person, email: doc.email }, "That email address is already in use.");
    await says(a, `/team/${admin.id}/remove`, {}, "You cannot remove yourself.");
    await says(a, "/settings/recordings", {}, "Pick a rule, and for a number of days give a whole number from 1 to 3650.");
    await says(a, "/settings/consent", {}, "Write the reminder your organisation wants shown beside the record button.");
    await says(a, "/formats/999999/remove", {}, "That format was not found.");
    await says(c, "/patients/999999", undefined, "That patient was not found.");
    await says(c, `/visits/${draftVisit}/recording`, undefined, "No recording is kept for that visit.");
    await says(c, `/visits/${signedVisit}/speakers`, {}, "This visit has a signed note. Its speakers can no longer be changed.");
    await says(
      c,
      `/visits/${draftVisit}/speakers`,
      { clinician: "Nobody Here" },
      "Pick the clinician from the speakers in this transcript.",
    );
    await says(c, `/visits/${draftVisit}/draft`, { format: "nope" }, "Pick a note format.");
    await says(c, `/visits/${draftVisit}/draft`, { format: "custom:999999" }, "That format is no longer available. Pick another.");
    await says(c, "/account/style", { style: "nope", length: "nope" }, "Pick a style and a length.");
    await says(c, "/facts/nope/1", {}, "Not found.");
  });

  it("a transcript file over the size limit is refused", async () => {
    const s = sessions[doc.email];
    const form = new FormData();
    form.append("_csrf", s.csrf);
    form.append("file", new Blob([Buffer.alloc(20 * 1024 * 1024 + 1, 97)], { type: "text/plain" }), "big.txt");
    const v = await inA((q) => getVisit(q, draftVisit));
    for (const [k, val] of Object.entries({ patientId: v.patient_id, clinicianId: doc.id, visitDate: "2026-11-20", visitType: "office" }))
      form.append(k, String(val));
    const r = await fetch(`${base}/visits?_csrf=${encodeURIComponent(s.csrf)}`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: s.cookie },
      body: form,
    });
    expect(await r.text()).toContain("That file is larger than");
  }, 30000);
});
