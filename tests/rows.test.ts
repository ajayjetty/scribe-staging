/** Task 60: the medication and problem lists as real rows of a Word table. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { getModel } from "../server/model";
import type { Draft } from "../server/model/types";
import { signNote, storeDraft, type User } from "../server/notes";
import { addTemplate, approveDocument, createDocument, exportDocument, getDocument, getTemplate, loadContext } from "../server/paperwork";
import { getVisit } from "../server/visits";

let w: World, doc: User, admin: User;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const tr = (...cells: string[]) => `<w:tr>${cells.map((c) => `<w:tc><w:p><w:r><w:t>${c}</w:t></w:r></w:p></w:tc>`).join("")}</w:tr>`;
function withTable(rows: string): Buffer {
  const zip = new PizZip(makeDocx([{ text: "Patient: [Patient Name]" }, { text: "TABLE" }]));
  const xml = zip
    .file("word/document.xml")!
    .asText()
    .replace(/<w:p>(?:(?!<w:p>)[\s\S])*?TABLE[\s\S]*?<\/w:p>/, `<w:tbl>${rows}</w:tbl>`);
  zip.file("word/document.xml", xml);
  return zip.generate({ type: "nodebuffer" });
}
const MEDS = withTable(
  tr("Medicine", "Dose", "New dose", "How often") +
    tr("[[row:medication]][Name]", "[Dose]", "[New Dose]", "[Frequency]") +
    tr("End", "", "", ""),
);
const PROBLEMS = withTable(tr("[[row:problem]][Problem]"));
const cells = (b: Buffer): string[][] =>
  [
    ...new PizZip(b)
      .file("word/document.xml")!
      .asText()
      .matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g),
  ].map((r) =>
    [...r[0].matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map((c) =>
      [...c[1].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(""),
    ),
  );
async function letter(file: Buffer, reason: string, change: (d: Draft) => Draft = (d) => d) {
  const visit = await visitId(w, w.orgA, reason);
  const v = await inA((q) => getVisit(q, visit));
  const draft = change(await getModel().draft(v.transcript, "soap"));
  const note = (await inA((q) => storeDraft(q, doc, v, "soap", draft, "test"))).noteId;
  await inA((q) => signNote(q, doc, note, true));
  const template = await inA((q) => addTemplate(q, admin, "List", "other", file));
  const id = await inA(async (q) => createDocument(q, doc, await loadContext(q, note), template));
  return { id, template };
}

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  admin = await w.user(w.orgA, "admin");
});
afterAll(() => w.db.close());

describe("a list in a table", () => {
  it("has one real row per medicine, each cell its own value with its own source words, and the rows around it stay", async () => {
    const { id, template } = await letter(MEDS, "Diabetes");
    expect((await inA((q) => getTemplate(q, template))).tokens).toEqual(["[Patient Name]"]); // the row's blanks are not offered for mapping
    const d = await inA((q) => getDocument(q, id));
    expect(d.fields.find((f) => f.token === "[New Dose #2]")).toMatchObject({
      value: "20 mg",
      source: "note",
      label: "Medication 2: new dose",
      source_words: "increase the lisinopril to 20 milligrams once a day",
    });
    expect(d.fields.find((f) => f.token === "[Dose #2]")!.source_words).toBe("lisinopril 10 milligrams once a day");
    await inA((q) => approveDocument(q, doc, id, true));
    expect(cells((await inA((q) => exportDocument(q, doc, id))).file)).toEqual([
      ["Medicine", "Dose", "New dose", "How often"],
      ["metformin", "1000 mg", "not stated", "twice a day"],
      ["lisinopril", "10 mg", "20 mg", "once a day"],
      ["End", "", "", ""],
    ]);
  });

  it("with no entries says so in one row, and never drops the table", async () => {
    const { id } = await letter(MEDS, "Sore throat", (d) => ({ ...d, medications: [] }));
    expect(cells((await inA((q) => getDocument(q, id))).file)[1]).toEqual(["None stated", "", "", ""]);
  });

  it("works for problems too", async () => {
    const { id } = await letter(PROBLEMS, "knee");
    const rows = cells((await inA((q) => getDocument(q, id))).file);
    expect(rows.length).toBeGreaterThan(0);
    for (const [cell] of rows) expect(cell).not.toContain("[");
  });

  it("is refused at upload for a list Scribe does not keep, and outside a plain table", async () => {
    await expect(inA((q) => addTemplate(q, admin, "x", "other", withTable(tr("[[row:allergy]][Name]"))))).rejects.toThrow(
      /"allergy" is not a list Scribe can repeat/,
    );
    await expect(inA((q) => addTemplate(q, admin, "x", "other", makeDocx([{ text: "[[row:medication]][Name]" }])))).rejects.toThrow(
      "A repeated row has to be a row of a plain table, not of a table inside another table.",
    );
  });
});
