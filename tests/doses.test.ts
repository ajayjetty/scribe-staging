/** A dose change is one medication with a typed current dose and new dose, each with the words it came from. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { world, within, type World } from "./helpers";
import { fingerprint } from "../server/approvals";
import { parseKind } from "../server/kinds";
import type { Draft } from "../server/model/types";
import { amendNote, getNote, sayMedication, signNote, storeDraft, type User } from "../server/notes";
import { createDocument, editField, getDocument, loadContext } from "../server/paperwork";
import { createVisit, getVisit } from "../server/visits";

const CURRENT = "Are you taking the lisinopril 10 milligrams every day?";
const RAISED = "I am going to increase the lisinopril to 20 milligrams once a day.";
const TRANSCRIPT = `Clinician: ${CURRENT}\nPatient: Every morning.\nClinician: ${RAISED}`;
type Med = Draft["medications"][number];
const med = (doseValue: number, quote: string, more: Partial<Med> = {}): Med => ({
  name: "lisinopril",
  doseValue,
  doseUnit: "mg",
  route: "oral",
  frequency: null,
  quote,
  ...more,
});
const change = (over: Partial<Med> = {}): Med => med(10, CURRENT, { newDoseValue: 20, newDoseUnit: "mg", newDoseQuote: RAISED, ...over });

let w: World, doc: User;
beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
});
afterAll(() => w.db.close());

async function noteWith(medications: Med[]): Promise<number> {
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
  return (await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"))).noteId;
}
async function letterOf(noteId: number): Promise<number> {
  const template = (
    await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1"))
  )[0].id;
  const ctx = await within(w, w.orgA, (q) => loadContext(q, noteId));
  return within(w, w.orgA, (q) => createDocument(q, doc, ctx, template));
}
const medsBlank = async (id: number) =>
  (await within(w, w.orgA, (q) => getDocument(q, id))).fields.find((f) => f.token === "[Medications]")!;

describe("a dose change", () => {
  it("is one entry with both doses typed, each pointing at its own words, and is carried into a correction", async () => {
    const id = await noteWith([change()]);
    const m = (await within(w, w.orgA, (q) => getNote(q, id))).facts.medication[0];
    expect(m).toMatchObject({ source: "transcript", as_said: CURRENT, new_as_said: RAISED });
    expect([Number(m.dose_value), Number(m.new_dose_value), m.new_dose_unit]).toEqual([10, 20, "mg"]);
    expect(TRANSCRIPT.slice(m.new_source_start, m.new_source_end)).toBe(RAISED);
    expect(sayMedication(m)).toBe("lisinopril, current 10 mg, new 20 mg, oral");
    await within(w, w.orgA, (q) => signNote(q, doc, id, true));
    expect((await within(w, w.orgA, (q) => getNote(q, id))).intact).toBe(true);
    const letter = await letterOf(id);
    expect(await medsBlank(letter)).toMatchObject({ value: "lisinopril, current 10 mg, new 20 mg, oral", source: "note" });
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, id));
    expect((await within(w, w.orgA, (q) => getNote(q, next))).facts.medication[0]).toMatchObject({
      new_as_said: RAISED,
      new_source_start: m.new_source_start,
    });
  });

  it("is not traced when the new dose is not in its own words, or has none", async () => {
    for (const bad of [
      change({ newDoseValue: 40 }),
      change({ newDoseQuote: null }),
      change({ newDoseQuote: "increase it to 20 milligrams tomorrow" }),
    ]) {
      const id = await noteWith([bad]);
      expect((await within(w, w.orgA, (q) => getNote(q, id))).facts.medication[0].source).toBe("untraced");
      await expect(within(w, w.orgA, (q) => signNote(q, doc, id, true))).rejects.toThrow(/not found in the transcript/);
    }
  });

  it("held as two separate entries at different doses waits for a clinician", async () => {
    const id = await noteWith([med(10, CURRENT), med(20, RAISED)]);
    expect((await within(w, w.orgA, (q) => getNote(q, id))).facts.medication.map((m) => m.source)).toEqual(["untraced", "untraced"]);
    await expect(within(w, w.orgA, (q) => signNote(q, doc, id, true))).rejects.toThrow(/not found in the transcript/);
  });

  it("a medicine with one dose reads as it always did", async () => {
    const id = await noteWith([med(20, RAISED)]);
    const m = (await within(w, w.orgA, (q) => getNote(q, id))).facts.medication[0];
    expect(m.source).toBe("transcript");
    expect(sayMedication(m)).toBe("lisinopril, 20 mg, oral");
  });
});

describe("a note signed before the new-dose fields existed", () => {
  it("still verifies; a list with two unmarked doses is held until a person types it; tampering with the new field is caught", async () => {
    const id = await noteWith([med(20, RAISED)]);
    // The shape older drafts were stored in: two rows, no new-dose values. Added by the owner's login before signing.
    await w.db.q(
      "INSERT INTO medications (org_id, note_id, name, dose_value, dose_unit, as_said, source) SELECT org_id, note_id, name, 10, dose_unit, $2, 'transcript' FROM medications WHERE note_id = $1",
      [id, CURRENT],
    );
    await within(w, w.orgA, (q) => signNote(q, doc, id, true));
    const signed = await within(w, w.orgA, (q) => getNote(q, id));
    expect(signed.intact).toBe(true);
    // The signature is byte for byte what the code made before these fields existed: five medication columns.
    const before = fingerprint({
      format: signed.note.format,
      version: signed.note.version,
      items: signed.items.map((i) => [i.section, i.text, i.source]),
      facts: [
        signed.facts.medication.map((m) => [m.name, m.dose_value, m.dose_unit, m.route, m.frequency].map((v) => String(v ?? ""))),
        [],
        [],
        [],
      ],
    });
    expect(signed.note.signed_hash).toBe(before);
    const letter = await letterOf(id);
    const blank = await medsBlank(letter);
    expect(blank.source).toBe("untraced");
    expect(blank.value).toContain("lisinopril, 20 mg");
    expect((await within(w, w.orgA, (q) => getDocument(q, letter))).check.readyToApprove).toBe(false);
    await within(w, w.orgA, (q) => editField(q, doc, blank.id, "lisinopril, current 10 mg, new 20 mg"));
    expect((await medsBlank(letter)).value).toBe("lisinopril, current 10 mg, new 20 mg");

    await w.db.exec("ALTER TABLE medications DISABLE TRIGGER USER");
    await w.db.q("UPDATE medications SET new_dose_value = 80 WHERE note_id = $1", [id]);
    await w.db.exec("ALTER TABLE medications ENABLE TRIGGER USER");
    expect((await within(w, w.orgA, (q) => getNote(q, id))).intact).toBe(false);
  });
});
