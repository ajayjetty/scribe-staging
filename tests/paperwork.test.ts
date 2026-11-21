/** Paperwork: every blank has a source, nothing is final without a clinician's yes, nothing leaves unapproved or out of date. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { textOf } from "../server/engine/docx";
import { catalog, codeSourceLines, decideCode, storeSuggestions, suggestionsOf } from "../server/codes";
import { getModel } from "../server/model";
import { amendNote, getNote, signNote, storeDraft, type User } from "../server/notes";
import { getVisit } from "../server/visits";
import {
  addTemplate,
  approveDocument,
  blanksOf,
  createDocument,
  editField,
  exportDocument,
  getDocument,
  loadContext,
  mapTemplate,
  plainSourceLines,
} from "../server/paperwork";

let w: World, doc: User, staff: User, admin: User, noteId: number;
const tpl = async (name: string): Promise<number> =>
  (await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE name = $1", [name])))[0].id;

async function make(templateName: string, by: User = staff, note = noteId): Promise<number> {
  const tid = await tpl(templateName);
  return within(w, w.orgA, async (q) => {
    const ctx = await loadContext(q, note);
    ctx.plain = await getModel().plain(plainSourceLines(ctx.full));
    return createDocument(q, by, ctx, tid);
  });
}

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  admin = await w.user(w.orgA, "admin");
  const vid = await visitId(w, w.orgA, "knee");
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  const draft = await getModel().draft(visit.transcript, "soap");
  noteId = (await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"))).noteId;
});
afterAll(async () => {
  await w.db.close();
});

describe("paperwork", () => {
  it("cannot be made from a note that is not signed: refused by the app and by the database", async () => {
    await expect(make("Referral letter")).rejects.toThrow(/signed note/);
    const tid = await tpl("Referral letter");
    await expect(
      within(w, w.orgA, (q) =>
        q(
          `INSERT INTO documents (org_id, note_id, note_version, template_id, kind, title, created_by) VALUES ($1,$2,1,$3,'referral_letter','x',$4)`,
          [w.orgA, noteId, tid, staff.id],
        ),
      ),
    ).rejects.toThrow(/only be made from a signed note/);
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
  });

  it("fills a referral letter with a source on every blank", async () => {
    const made = await make("Referral letter");
    const d = await within(w, w.orgA, (q) => getDocument(q, made));
    expect(d.check).toMatchObject({ problems: 0, readyToApprove: true });
    const by = Object.fromEntries(d.fields.map((f) => [f.token, f]));
    expect(by["[Patient Name]"]).toMatchObject({
      value: "Casey Brook (demo)",
      source: "record",
      source_ref: "patients.given_name, family_name",
    });
    expect(by["[Referred To]"]).toMatchObject({ value: "Orthopedics", source: "note" });
    expect(by["[Referred To]"].source_words).toContain("refer you to orthopedics");
    expect(by["[Medications]"].value).toBe("naproxen, 500 mg, oral, twice a day");
    expect(d.fields.every((f) => ["record", "note"].includes(f.source) && f.source_ref)).toBe(true);
    expect(d.text).toContain("To: Orthopedics");
    expect(d.text).not.toMatch(/\[[A-Z][^\]]*\]/);
  });

  it("only a clinician approves, with the tick; an unapproved document cannot be exported", async () => {
    const id = await make("Prior-authorization letter");
    await expect(within(w, w.orgA, (q) => exportDocument(q, staff, id))).rejects.toThrow(/has not approved/);
    await expect(within(w, w.orgA, (q) => approveDocument(q, staff, id, true))).rejects.toThrow(/Only a clinician/);
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, id, false))).rejects.toThrow(/Tick the box/);
    await within(w, w.orgA, (q) => approveDocument(q, doc, id, true));
    const out = await within(w, w.orgA, (q) => exportDocument(q, staff, id));
    expect(out.fileName).toMatch(/\.docx$/);
    const text = textOf(out.file);
    expect(text).toContain("MRI of the right knee without contrast");
    expect(text).toContain("Member ID: EX-000112");
    // Approved means fixed: by the app and by the database.
    const f = (await within(w, w.orgA, (q) => getDocument(q, id))).fields[0];
    await expect(within(w, w.orgA, (q) => editField(q, staff, f.id, "changed"))).rejects.toThrow(/approved document cannot be changed/);
    await expect(within(w, w.orgA, (q) => q("UPDATE document_fields SET value = 'changed' WHERE id = $1", [f.id]))).rejects.toThrow(
      /approved document cannot be changed/,
    );
    await expect(within(w, w.orgA, (q) => q("UPDATE documents SET title = 'changed' WHERE id = $1", [id]))).rejects.toThrow(
      /approved document cannot be changed/,
    );
    const audit = await within(w, w.orgA, (q) =>
      q("SELECT action, user_id FROM audit_events WHERE subject_kind = 'document' AND subject_id = $1 ORDER BY id", [id]),
    );
    expect(audit.map((a) => a.action)).toEqual(["create_document", "approve_document", "export_document"]);
    expect(audit.map((a) => a.user_id)).toEqual([staff.id, doc.id, staff.id]);
  });

  it("a blank with no value blocks approval until a person types it, and the typed value is marked as typed", async () => {
    const docx = makeDocx([{ text: "Patient: [Patient Name]" }, { text: "Fax to: [Fax Number]" }]);
    await expect(within(w, w.orgA, (q) => addTemplate(q, staff, "Cover sheet", "other", docx))).rejects.toThrow(/Only an admin/);
    await expect(within(w, w.orgA, (q) => addTemplate(q, admin, "Empty", "other", makeDocx([{ text: "no blanks here" }])))).rejects.toThrow(
      /No blanks were found/,
    );
    const tid = await within(w, w.orgA, (q) => addTemplate(q, admin, "Cover sheet", "other", docx));
    expect(blanksOf(docx)).toEqual(["[Patient Name]", "[Fax Number]"]);
    await expect(within(w, w.orgA, (q) => mapTemplate(q, admin, tid, { "[Fax Number]": "not.a.field" }))).rejects.toThrow(/not a field/);
    const id = await within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tid));
    let d = await within(w, w.orgA, (q) => getDocument(q, id));
    expect(d.check).toMatchObject({ problems: 1, readyToApprove: false });
    expect(d.check.rows[0]).toMatchObject({ token: "[Fax Number]", state: "missing" });
    expect(d.text).toContain("[Fax Number]");
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, id, true))).rejects.toThrow(/still blank/);
    await expect(
      within(w, w.orgA, (q) =>
        q("UPDATE documents SET status = 'approved', approved_by = $1, approved_at = now(), approved_hash = 'x' WHERE id = $2", [
          doc.id,
          id,
        ]),
      ),
    ).rejects.toThrow(/blank still empty or a value with no source/);
    await within(w, w.orgA, (q) => editField(q, staff, d.fields.find((f) => f.token === "[Fax Number]")!.id, "555-0199"));
    d = await within(w, w.orgA, (q) => getDocument(q, id));
    expect(d.fields.find((f) => f.token === "[Fax Number]")).toMatchObject({ value: "555-0199", source: "clinician", edited_by: staff.id });
    await within(w, w.orgA, (q) => approveDocument(q, doc, id, true));
  });

  it("a plain-language sentence that is not backed by the note makes its blank untraced, which blocks approval", async () => {
    const tid = await tpl("Visit summary for the patient");
    const id = await within(w, w.orgA, async (q) => {
      const ctx = await loadContext(q, noteId);
      ctx.plain = [
        { text: "You need an MRI of your right knee.", quote: "MRI of the right knee without contrast." },
        { text: "You will need surgery.", quote: "Surgery is planned." },
      ];
      return createDocument(q, staff, ctx, tid);
    });
    const d = await within(w, w.orgA, (q) => getDocument(q, id));
    expect(d.check.rows[0]).toMatchObject({ token: "[Plain Summary]", state: "untraced" });
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, id, true))).rejects.toThrow(/no source/);
  });

  it("suggests codes only from the list and only with words that are in the signed note", async () => {
    const full = await within(w, w.orgA, (q) => getNote(q, noteId));
    const picks = await getModel().codes(
      codeSourceLines(full).map((l) => l.text),
      catalog(),
    );
    picks.push({ code: "Z99.99-made-up", quote: "Right knee pain" }, { code: "I10", quote: "blood pressure is high" });
    const r = await within(w, w.orgA, (q) => storeSuggestions(q, staff, full, picks));
    expect(r).toEqual({ kept: 1, dropped: 2 });
    const s = await within(w, w.orgA, (q) => suggestionsOf(q, noteId));
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ code: "M25.561", state: "suggested", source_words: "Right knee pain" });
    expect(s[0].line_text).toContain(s[0].source_words);
    await within(w, w.orgA, (q) => decideCode(q, staff, s[0].id, "accepted"));
    expect((await within(w, w.orgA, (q) => suggestionsOf(q, noteId)))[0]).toMatchObject({ state: "accepted", decided_by: staff.id });
  });

  it("when the note is corrected, documents made from the earlier version go out of date and cannot be approved or exported", async () => {
    const approved = await make("Referral letter");
    await within(w, w.orgA, (q) => approveDocument(q, doc, approved, true));
    const waiting = await make("Referral letter");
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, noteId));
    // Still exportable while the correction is only a draft: the signed version is still the note of record.
    await within(w, w.orgA, (q) => exportDocument(q, staff, approved));
    await within(w, w.orgA, (q) => signNote(q, doc, next, true));
    for (const id of [approved, waiting]) expect((await within(w, w.orgA, (q) => getDocument(q, id))).doc.status).toBe("out_of_date");
    await expect(within(w, w.orgA, (q) => exportDocument(q, staff, approved))).rejects.toThrow(/out of date/);
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, waiting, true))).rejects.toThrow(/corrected after/);
    await expect(within(w, w.orgA, (q) => q("UPDATE documents SET status = 'approved' WHERE id = $1", [waiting]))).rejects.toThrow(
      /out of date/,
    );
    await expect(make("Referral letter", staff, noteId)).rejects.toThrow(/current signed note/);
    const fresh = await make("Referral letter", staff, next);
    expect((await within(w, w.orgA, (q) => getDocument(q, fresh))).doc).toMatchObject({ status: "draft", note_version: 2 });
  });
});
