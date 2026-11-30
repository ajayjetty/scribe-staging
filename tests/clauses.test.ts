/** Task 59: an optional block in a template, kept only when the note has a plan item of that kind. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { makeDocx } from "../server/docxBuild";
import { getModel } from "../server/model";
import { signNote, storeDraft, type User } from "../server/notes";
import { addTemplate, blanksOf, createDocument, getDocument, loadContext } from "../server/paperwork";
import { getVisit } from "../server/visits";

let w: World, doc: User, admin: User, templateId: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const FILE = makeDocx([
  { text: "Patient: [Patient Name]" },
  { text: "Please call us." },
  { text: "[[clause:referral]]" },
  { text: "Please call us." },
  { text: "Referred to [Referred To]" },
  { text: "[[/clause]]" },
  { text: "[[clause:test]]Tests ordered: [Tests Ordered][[/clause]]" },
  { text: "Goodbye" },
]);
async function letterFor(reason: string): Promise<{ text: string; tokens: string[] }> {
  const visit = await visitId(w, w.orgA, reason);
  const v = await inA((q) => getVisit(q, visit));
  const d = await getModel().draft(v.transcript, "soap");
  const { noteId } = await inA((q) => storeDraft(q, doc, v, "soap", d, "test"));
  await inA((q) => signNote(q, doc, noteId, true));
  const id = await inA(async (q) => createDocument(q, doc, await loadContext(q, noteId), templateId));
  const out = await inA((q) => getDocument(q, id));
  return { text: out.text, tokens: out.fields.map((f) => f.token as string) };
}

beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  admin = await w.user(w.orgA, "admin");
  templateId = await inA((q) => addTemplate(q, admin, "Optional blocks", "other", FILE));
});
afterAll(() => w.db.close());

describe("an optional block", () => {
  it("its marks are never taken for blanks", () => {
    expect(blanksOf(FILE).sort()).toEqual(["[Patient Name]", "[Referred To]", "[Tests Ordered]"]);
  });

  it("appears when the note has a plan item of that kind, and the other block is gone with its blanks", async () => {
    const knee = await letterFor("knee"); // has a referral, no test
    expect(knee.text).toContain("Referred to ");
    expect(knee.text).not.toContain("Tests ordered");
    expect(knee.tokens.sort()).toEqual(["[Patient Name]", "[Referred To]"]); // an absent block's blank does not block approval
    expect(knee.text).not.toContain("[[");
    expect(knee.text.match(/Please call us\./g)).toHaveLength(2);
  });

  it("taking one block out leaves an identical paragraph outside it where it stands", async () => {
    const sugar = await letterFor("Diabetes"); // has a test, no referral
    expect(sugar.tokens.sort()).toEqual(["[Patient Name]", "[Tests Ordered]"]);
    const at = (s: string) => sugar.text.indexOf(s);
    expect(sugar.text.match(/Please call us\./g)).toHaveLength(1);
    expect(at("Patient:")).toBeLessThan(at("Please call us."));
    expect(at("Please call us.")).toBeLessThan(at("Tests ordered:"));
  });

  it("with a kind that is not a plan kind, or not closed, is refused at upload", async () => {
    const bad = (text: string) => inA((q) => addTemplate(q, admin, "x", "other", makeDocx([{ text: "[Patient Name]" }, { text }])));
    await expect(bad("[[clause:surgery]]x[[/clause]]")).rejects.toThrow(/"surgery" is not a kind of plan item/);
    await expect(bad("[[clause:referral]]x")).rejects.toThrow(
      "An optional block in that file is opened and not closed, or closed and not opened.",
    );
    await expect(bad("x[[/clause]]")).rejects.toThrow("An optional block in that file is opened and not closed, or closed and not opened.");
  });
});
