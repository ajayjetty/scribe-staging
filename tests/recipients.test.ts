/** Task 66: specialists and payers as typed records, and the letter that is filled from them. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { textOf } from "../server/engine/docx";
import { getModel } from "../server/model";
import { signNote, storeDraft, type User } from "../server/notes";
import { addTemplate, approveDocument, createDocument, exportDocument, getDocument, loadContext } from "../server/paperwork";
import { addRecipient, getRecipient, listRecipients, removeRecipient } from "../server/recipients";
import { getVisit } from "../server/visits";

let w: World, doc: User, staff: User, admin: User, noteId: number, templateId: number, heart: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const entry = {
  kind: "specialist",
  name: "Dr. Sam Okoye (demo)",
  specialty: "Cardiology",
  address: "9 Sample Way, Sampletown",
  phone: "555-0177",
  fax: "",
};

beforeAll(async () => {
  w = await world();
  [doc, staff, admin] = await Promise.all([w.user(w.orgA, "clinician"), w.user(w.orgA, "staff"), w.user(w.orgA, "admin")]);
  const visit = await visitId(w, w.orgA, "knee");
  const v = await inA((q) => getVisit(q, visit));
  const d = await getModel().draft(v.transcript, "soap");
  noteId = (await inA((q) => storeDraft(q, doc, v, "soap", d, "test"))).noteId;
  await inA((q) => signNote(q, doc, noteId, true));
  const file = makeDocx([
    { text: "[Recipient Name], [Recipient Specialty]" },
    { text: "[Recipient Address]" },
    { text: "Patient: [Patient Name]" },
  ]);
  templateId = await inA((q) => addTemplate(q, admin, "Letter to a specialist", "other", file));
  heart = await inA((q) => addRecipient(q, staff, entry));
});
afterAll(() => w.db.close());

describe("the recipient directory", () => {
  it("is kept by staff and admins, checked by its contract, and recorded", async () => {
    await expect(inA((q) => addRecipient(q, doc, entry))).rejects.toThrow("Staff and admins keep the recipient directory.");
    await expect(inA((q) => addRecipient(q, staff, { ...entry, name: " " }))).rejects.toThrow("Name is needed.");
    await expect(inA((q) => addRecipient(q, staff, { ...entry, kind: "friend" }))).rejects.toThrow(/Kind/);
    const row = (
      await inA((q) => q("SELECT action, changes FROM audit_events WHERE subject_kind = 'recipient' AND subject_id = $1", [heart]))
    )[0];
    expect(row.action).toBe("add_recipient");
    expect(row.changes).toContainEqual({ field: "name", before: null, after: entry.name });
    expect((await inA((q) => getRecipient(q, heart))).fax).toBeNull(); // not given is empty, never a guess
  });

  it("belongs to one organisation alone", async () => {
    expect(await within(w, w.orgB, (q) => listRecipients(q))).toEqual([]);
    await expect(within(w, w.orgB, (q) => getRecipient(q, heart))).rejects.toThrow("That recipient was not found.");
    await expect(
      within(w, w.orgB, (q) =>
        q("INSERT INTO recipients (org_id, kind, name, created_by) VALUES ($1, 'other', 'x', $2)", [w.orgA, staff.id]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("fills a letter, each blank with its source, and the letter keeps its words after the entry is removed", async () => {
    const id = await inA(async (q) => createDocument(q, staff, await loadContext(q, noteId, heart), templateId));
    const d = await inA((q) => getDocument(q, id));
    const of = (t: string) => d.fields.find((f) => f.token === t)!;
    expect(of("[Recipient Name]")).toMatchObject({ value: entry.name, source: "record", source_ref: "recipients.name" });
    expect(of("[Recipient Address]").value).toBe(entry.address);
    expect(d.doc.recipient_id).toBe(heart);
    await inA((q) => approveDocument(q, doc, id, true));
    await inA((q) => removeRecipient(q, admin, heart));
    const text = textOf((await inA((q) => exportDocument(q, doc, id))).file);
    expect(text).toContain("Dr. Sam Okoye (demo), Cardiology");
    expect(text).toContain("9 Sample Way, Sampletown");
    expect((await inA((q) => listRecipients(q))).map((r) => r.id)).not.toContain(heart);
    await expect(inA((q) => loadContext(q, noteId, heart))).rejects.toThrow("That recipient was not found.");
  });

  it("with no recipient picked, the blanks stay empty and block approval", async () => {
    const id = await inA(async (q) => createDocument(q, staff, await loadContext(q, noteId), templateId));
    const d = await inA((q) => getDocument(q, id));
    expect(d.fields.find((f) => f.token === "[Recipient Name]")!.value).toBeNull();
    expect(d.check.readyToApprove).toBe(false);
  });
});
