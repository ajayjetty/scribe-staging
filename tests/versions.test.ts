/** Task 64: a document filled again keeps the earlier one, marked replaced. Task 61: a letterhead is never written into unless a blank is marked there. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { fillDocx } from "../server/engine/docx";
import { getModel } from "../server/model";
import { amendNote, signNote, storeDraft, type User } from "../server/notes";
import { approveDocument, blanksOf, createDocument, editField, exportDocument, getDocument, loadContext } from "../server/paperwork";
import { getVisit } from "../server/visits";

let w: World, doc: User, noteId: number, templateId: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const make = async (): Promise<number> => inA(async (q) => createDocument(q, doc, await loadContext(q, noteId), templateId));
const status = async (id: number): Promise<string> => (await inA((q) => getDocument(q, id))).doc.status;
const complete = async (id: number): Promise<void> => {
  for (const f of (await inA((q) => getDocument(q, id))).fields.filter((x) => !x.value || x.source === "untraced"))
    await inA((q) => editField(q, doc, f.id, "Typed by a person"));
};

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  const visit = await visitId(w, w.orgA, "knee");
  const v = await inA((q) => getVisit(q, visit));
  const d = await getModel().draft(v.transcript, "soap");
  noteId = (await inA((q) => storeDraft(q, doc, v, "soap", d, "test"))).noteId;
  await inA((q) => signNote(q, doc, noteId, true));
  templateId = (await inA((q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1")))[0].id;
});
afterAll(() => w.db.close());

describe("a document filled again", () => {
  it("replaces the earlier draft, which is kept, cannot be edited or approved, and says so", async () => {
    const first = await make();
    const second = await make();
    expect([await status(first), await status(second)]).toEqual(["replaced", "draft"]);
    const field = (await inA((q) => getDocument(q, first))).fields[0].id as number;
    await expect(inA((q) => editField(q, doc, field, "x"))).rejects.toThrow(
      "This document was replaced by a newer one and cannot be changed.",
    );
    await expect(inA((q) => approveDocument(q, doc, first, true))).rejects.toThrow(
      "This document was replaced by a newer one. Open the newer one.",
    );
    await expect(inA((q) => exportDocument(q, doc, first))).rejects.toThrow(
      "This document was replaced by a newer one. Open the newer one.",
    );
    // The database refuses it too, whoever asks.
    await expect(inA((q) => q("UPDATE documents SET status = 'draft' WHERE id = $1", [first]))).rejects.toThrow(
      /was replaced and cannot be changed/,
    );
  });

  it("leaves an approved one in force until the new one is approved, and leaves another template's document alone", async () => {
    const approved = await make();
    await complete(approved);
    await inA((q) => approveDocument(q, doc, approved, true));
    const other = await inA(async (q) =>
      createDocument(q, doc, await loadContext(q, noteId), (await q("SELECT id FROM form_templates WHERE kind = 'lab_requisition'"))[0].id),
    );
    const next = await make();
    expect([await status(approved), await status(next), await status(other)]).toEqual(["approved", "draft", "draft"]);
    expect((await inA((q) => exportDocument(q, doc, approved))).fileName).toMatch(/referral-letter/); // still downloadable
    await complete(next);
    await inA((q) => approveDocument(q, doc, next, true));
    expect([await status(approved), await status(next)]).toEqual(["replaced", "approved"]);
    const row = (
      await inA((q) =>
        q("SELECT action, detail FROM audit_events WHERE subject_id = $1 AND action = 'create_document' ORDER BY id DESC LIMIT 1", [next]),
      )
    )[0];
    expect(row.action).toBe("create_document");
  });

  it("a replaced document stays replaced when its note is corrected, and the rest go out of date", async () => {
    const before = (await inA((q) => q("SELECT id, status FROM documents WHERE note_id = $1 ORDER BY id", [noteId]))).map((r) => [
      r.id,
      r.status,
    ]);
    const corrected = await inA((q) => amendNote(q, doc, noteId));
    await inA((q) => signNote(q, doc, corrected, true));
    for (const [id, was] of before) expect([id, await status(id)]).toEqual([id, was === "replaced" ? "replaced" : "out_of_date"]);
  });
});

describe("an organisation's letterhead", () => {
  const withHeader = (headerText: string, body: string): Buffer => {
    const zip = new PizZip(makeDocx([{ text: body }]));
    zip.file(
      "word/header1.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>${headerText}</w:t></w:r></w:p></w:hdr>`,
    );
    return zip.generate({ type: "nodebuffer" });
  };
  const header = (b: Buffer): string => new PizZip(b).file("word/header1.xml")!.asText();

  it("is not touched when it has no marked blank, even when its words match a value being filled in", () => {
    const file = withHeader("Casey Brook Clinic, 100 Example Street", "Dear [Patient Name]");
    const out = fillDocx(file, { "[Patient Name]": "Casey Brook Clinic" }).buffer;
    expect(header(out)).toBe(header(file));
    expect(new PizZip(out).file("word/document.xml")!.asText()).toContain("Casey Brook Clinic");
  });

  it("is filled where a blank is marked in it", () => {
    const file = withHeader("Letter for [Patient Name]", "Dear [Patient Name]");
    expect(blanksOf(file)).toContain("[Patient Name]");
    const out = fillDocx(file, { "[Patient Name]": "Casey Brook" }).buffer;
    expect(header(out)).toContain("Letter for Casey Brook");
    expect(header(out)).not.toContain("[Patient Name]");
    // A blank marked only in the letterhead is listed too, so it cannot leave unfilled and unnoticed.
    const onlyThere = withHeader("Record [Record Number]", "Dear [Patient Name]");
    expect(blanksOf(onlyThere).sort()).toEqual(["[Patient Name]", "[Record Number]"]);
    expect(header(fillDocx(onlyThere, { "[Patient Name]": "Casey Brook", "[Record Number]": "HS-0002" }).buffer)).toContain(
      "Record HS-0002",
    );
  });
});
