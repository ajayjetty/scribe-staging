/** Task 65: a second, different clinician for the kinds of document an organisation chooses. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { getModel } from "../server/model";
import { signNote, storeDraft, type User } from "../server/notes";
import {
  approveDocument,
  createDocument,
  editField,
  exportDocument,
  getDocument,
  loadContext,
  secondApproveDocument,
} from "../server/paperwork";
import { createPerson, setSecondApprovalKinds } from "../server/people";
import { getVisit } from "../server/visits";

let w: World, first: User, other: User, staff: User, noteId: number, letter: number, lab: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const ready = async (template: number): Promise<number> => {
  const id = await inA(async (q) => createDocument(q, first, await loadContext(q, noteId), template));
  for (const f of (await inA((q) => getDocument(q, id))).fields.filter((x) => !x.value || x.source === "untraced"))
    await inA((q) => editField(q, first, f.id, "Typed by a person"));
  return id;
};
const WAIT = "A second clinician has to approve this document before it can be downloaded.";

beforeAll(async () => {
  w = await world();
  first = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  const id = await inA((q) =>
    createPerson(q, {
      orgId: w.orgA,
      email: "second@harbor.demo",
      name: "Dr. Second (demo)",
      credentials: "MD",
      role: "clinician",
      passwordHash: "not a hash",
    }),
  );
  other = { ...first, id, email: "second@harbor.demo", name: "Dr. Second (demo)" };
  const visit = await visitId(w, w.orgA, "knee");
  const v = await inA((q) => getVisit(q, visit));
  noteId = (await inA(async (q) => storeDraft(q, first, v, "soap", await getModel().draft(v.transcript, "soap"), "test"))).noteId;
  await inA((q) => signNote(q, first, noteId, true));
  const t = async (kind: string) =>
    (await inA((q) => q("SELECT id FROM form_templates WHERE kind = $1 ORDER BY id LIMIT 1", [kind])))[0].id as number;
  letter = await t("referral_letter");
  lab = await t("lab_requisition");
  await inA((q) => setSecondApprovalKinds(q, ["referral_letter"]));
});
afterAll(() => w.db.close());

describe("a kind that needs two clinicians", () => {
  it("cannot be downloaded after one yes; the same person, staff and an unticked box are refused; a second clinician opens it", async () => {
    const id = await ready(letter);
    await expect(inA((q) => secondApproveDocument(q, other, id, true))).rejects.toThrow(
      "This document is not waiting for a second clinician.",
    );
    await inA((q) => approveDocument(q, first, id, true));
    await expect(inA((q) => exportDocument(q, first, id))).rejects.toThrow(WAIT);
    await expect(inA((q) => secondApproveDocument(q, first, id, true))).rejects.toThrow(
      "A second clinician has to approve this. You already approved it.",
    );
    await expect(inA((q) => secondApproveDocument(q, staff, id, true))).rejects.toThrow("Only a clinician can do this.");
    await expect(inA((q) => secondApproveDocument(q, other, id, false))).rejects.toThrow(/Tick the box/);
    await inA((q) => secondApproveDocument(q, other, id, true));
    expect((await inA((q) => getDocument(q, id))).doc).toMatchObject({
      approved_by: first.id,
      second_approved_by: other.id,
      second_approved_by_name: other.name,
    });
    expect((await inA((q) => exportDocument(q, staff, id))).fileType).toBe("docx");
    const row = (
      await inA((q) => q("SELECT user_id FROM audit_events WHERE action = 'second_approve_document' AND subject_id = $1", [id]))
    )[0];
    expect(row.user_id).toBe(other.id);
  });

  it("the database refuses the same person, a change slipped in with the second yes, and a second yes nobody asked for", async () => {
    const id = await ready(letter);
    await inA((q) => approveDocument(q, first, id, true));
    const write = (sql: string, params: unknown[]) => inA((q) => q(sql, params));
    await expect(write("UPDATE documents SET second_approved_by = $1 WHERE id = $2", [first.id, id])).rejects.toThrow(
      /documents_second_is_another_person/,
    );
    await expect(write("UPDATE documents SET second_approved_by = $1, title = 'changed' WHERE id = $2", [other.id, id])).rejects.toThrow(
      /approved document cannot be changed/,
    );
    await expect(write("UPDATE documents SET needs_second = false WHERE id = $1", [id])).rejects.toThrow(
      /approved document cannot be changed/,
    );
    const plain = await ready(lab);
    await inA((q) => approveDocument(q, first, plain, true));
    await expect(write("UPDATE documents SET second_approved_by = $1 WHERE id = $2", [other.id, plain])).rejects.toThrow(
      /approved document cannot be changed/,
    );
  });

  it("a document already waiting keeps waiting when the rule is turned off; the one approved before stays in force meanwhile", async () => {
    const before = (
      await inA((q) =>
        q("SELECT id FROM documents WHERE template_id = $1 AND status = 'approved' AND second_approved_by IS NOT NULL", [letter]),
      )
    )[0].id as number;
    const id = await ready(letter);
    await inA((q) => approveDocument(q, first, id, true));
    await inA((q) => setSecondApprovalKinds(q, []));
    await expect(inA((q) => exportDocument(q, first, id))).rejects.toThrow(WAIT);
    expect((await inA((q) => exportDocument(q, first, before))).fileType).toBe("docx");
    await inA((q) => secondApproveDocument(q, other, id, true));
    expect((await inA((q) => getDocument(q, before))).doc.status).toBe("replaced");
  });

  it("other kinds, and every kind when nothing is ticked, need one yes as before", async () => {
    const id = await ready(letter);
    await inA((q) => approveDocument(q, first, id, true));
    expect((await inA((q) => exportDocument(q, first, id))).fileType).toBe("docx");
  });

  it("a second yes is refused when the fields no longer match what the first clinician approved, or the note was corrected", async () => {
    await inA((q) => setSecondApprovalKinds(q, ["referral_letter"]));
    const id = await ready(letter);
    await inA((q) => approveDocument(q, first, id, true));
    await w.db.exec("ALTER TABLE document_fields DISABLE TRIGGER USER");
    await w.db.q(
      "UPDATE document_fields SET value = 'Changed behind the app' WHERE id = (SELECT min(id) FROM document_fields WHERE document_id = $1)",
      [id],
    );
    await w.db.exec("ALTER TABLE document_fields ENABLE TRIGGER USER");
    await expect(inA((q) => secondApproveDocument(q, other, id, true))).rejects.toThrow(
      "This document no longer matches what the first clinician approved.",
    );
    await w.db.exec("ALTER TABLE notes DISABLE TRIGGER USER");
    await w.db.q("UPDATE notes SET status = 'replaced' WHERE id = $1", [noteId]);
    await w.db.exec("ALTER TABLE notes ENABLE TRIGGER USER");
    await expect(inA((q) => secondApproveDocument(q, other, id, true))).rejects.toThrow(
      "The note was corrected after this document was approved. It cannot be approved again.",
    );
  });
});
