/** Task 58: blanks drawn as underscores in an uploaded Word template, and what the admin calls them. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import PizZip from "pizzip";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { nameUnderscores, textOf } from "../server/engine/docx";
import { getModel } from "../server/model";
import { signNote, storeDraft, type User } from "../server/notes";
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
} from "../server/paperwork";
import { getVisit } from "../server/visits";

let w: World, doc: User, admin: User, noteId: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  admin = await w.user(w.orgA, "admin");
  const v = await inA(async (q) => getVisit(q, (await q("SELECT id FROM visits WHERE reason ILIKE '%knee%'"))[0].id));
  noteId = (await inA(async (q) => storeDraft(q, doc, v, "soap", await getModel().draft(v.transcript, "soap"), "test"))).noteId;
  await inA((q) => signNote(q, doc, noteId, true));
  expect(await visitId(w, w.orgA, "knee")).toBe(v.id);
});
afterAll(() => w.db.close());

describe("blanks drawn as underscores", () => {
  it("are each named after the words before them on their line, and never share a name", () => {
    const out = nameUnderscores(
      makeDocx([
        { text: "Name: ______ Date of birth: ____" },
        { text: "Name: ________" },
        { text: "________" },
        { text: "Smith & Sons: _____" },
      ]),
    );
    expect(out.named).toEqual(["[Name]", "[Date of birth]", "[Name 2]", "[Blank]", "[Smith & Sons]"]);
    expect(textOf(out.buffer).split("\n").filter(Boolean)).toEqual([
      "Name: [Name] Date of birth: [Date of birth]",
      "Name: [Name 2]",
      "[Blank]",
      "Smith & Sons: [Smith & Sons]",
    ]);
  });

  it("split across runs by Word are still one blank; two underscores are not a blank; a file with none is unchanged", () => {
    const zip = new PizZip(makeDocx([{ text: "PLACE" }]));
    const xml = zip
      .file("word/document.xml")!
      .asText()
      .replace(/<w:t[^>]*>PLACE<\/w:t>/, "<w:t>Phone: __</w:t></w:r><w:r><w:t>____</w:t>");
    zip.file("word/document.xml", xml);
    expect(nameUnderscores(zip.generate({ type: "nodebuffer" })).named).toEqual(["[Phone]"]);
    const plain = makeDocx([{ text: "snake__case [Patient Name]" }]);
    expect(nameUnderscores(plain)).toEqual({ buffer: plain, named: [] });
  });

  it("are uploaded, named and mapped by the admin, filled, and leave no underscore behind", async () => {
    const id = await inA((q) =>
      addTemplate(
        q,
        admin,
        "Old form",
        "other",
        makeDocx([{ text: "Name: ______" }, { text: "Seen on: ______" }, { text: "Room: ______" }]),
      ),
    );
    expect((await inA((q) => getTemplate(q, id))).tokens).toEqual(["[Name]", "[Seen on]", "[Room]"]);
    await expect(inA((q) => mapTemplate(q, admin, id, {}, { "[Room]": "x".repeat(81) }))).rejects.toThrow(
      "A blank's name can be up to 80 characters.",
    );
    await inA((q) => mapTemplate(q, admin, id, { "[Name]": "patient.fullName", "[Seen on]": "visit.date" }, { "[Room]": "Which room" }));
    const made = await inA(async (q) => createDocument(q, doc, await loadContext(q, noteId), id));
    const d = await inA((q) => getDocument(q, made));
    expect(d.fields.map((f) => [f.token, f.label, f.value])).toEqual([
      ["[Name]", "Patient name", "Casey Brook (demo)"],
      ["[Seen on]", expect.any(String), expect.stringMatching(/^\d{4}-/)],
      ["[Room]", "Which room", null],
    ]);
    expect(d.check.readyToApprove).toBe(false); // an unmapped blank waits for a person
    await inA((q) => editField(q, doc, d.fields[2].id, "Room 4"));
    await inA((q) => approveDocument(q, doc, made, true));
    const text = textOf((await inA((q) => exportDocument(q, doc, made))).file);
    expect(text).toContain("Name: Casey Brook (demo)");
    expect(text).toContain("Room: Room 4");
    expect(text).not.toContain("__");
  });
});
