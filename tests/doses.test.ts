/** Found by the first real-model run: a visit that raises a dose rightly holds two doses of one medicine. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { world, within, type World } from "./helpers";
import { parseKind } from "../server/kinds";
import type { Draft } from "../server/model/types";
import { signNote, storeDraft, type User } from "../server/notes";
import { createDocument, getDocument, loadContext } from "../server/paperwork";
import { createVisit, getVisit } from "../server/visits";

const CURRENT = "Are you taking the lisinopril 10 milligrams every day?";
const RAISED = "I am going to increase the lisinopril to 20 milligrams once a day.";
const TRANSCRIPT = `Clinician: ${CURRENT}\nPatient: Every morning.\nClinician: ${RAISED}`;
const med = (doseValue: number, quote: string): Draft["medications"][number] => ({
  name: "lisinopril",
  doseValue,
  doseUnit: "mg",
  route: "oral",
  frequency: null,
  quote,
});

let w: World, doc: User;
beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
});
afterAll(() => w.db.close());

async function letter(medications: Draft["medications"]): Promise<string[]> {
  const patient = (await within(w, w.orgA, (q) => q("SELECT id FROM patients ORDER BY id LIMIT 1")))[0].id;
  const cols = parseKind("visit", {
    patientId: patient,
    clinicianId: doc.id,
    visitDate: "2026-11-20",
    visitType: "office",
    reason: "Made up",
    transcript: TRANSCRIPT,
  });
  const id = await within(w, w.orgA, (q) => createVisit(q, { orgId: w.orgA, cols, source: "typed", createdBy: doc.id }));
  const visit = await within(w, w.orgA, (q) => getVisit(q, id));
  const draft: Draft = {
    items: [{ section: "plan", text: "Increase lisinopril.", quote: RAISED }],
    medications,
    vitals: [],
    problems: [],
    planItems: [],
  };
  const { noteId } = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
  await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
  const template = (
    await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1"))
  )[0].id;
  const ctx = await within(w, w.orgA, (q) => loadContext(q, noteId));
  const documentId = await within(w, w.orgA, (q) => createDocument(q, doc, ctx, template));
  return (await within(w, w.orgA, (q) => getDocument(q, documentId))).warnings;
}

describe("a letter listing two doses of one medicine", () => {
  it("tells the person approving it, naming both doses", async () => {
    expect(await letter([med(10, CURRENT), med(20, RAISED)])).toEqual([
      "lisinopril is listed at 10 mg and 20 mg. The list does not say which dose is current. Check it before approving.",
    ]);
  });
  it("says nothing when the medicine has one dose", async () => {
    expect(await letter([med(20, RAISED)])).toEqual([]);
  });
});
