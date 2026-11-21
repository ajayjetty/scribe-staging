/** The note: every line traced, nothing final without a clinician's yes, and a signed note that cannot be changed. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { DEMO_VISITS } from "../server/demo/visits";
import { NOTE_FORMATS } from "../server/kinds";
import { getModel } from "../server/model";
import { sortByRules } from "../server/model/standin";
import { addItem, amendNote, editItem, getNote, getVisit, removeItem, signNote, storeDraft, type User } from "../server/notes";
import type { Draft } from "../server/model/types";

let w: World, doc: User, staff: User;
beforeAll(async () => {
  w = await world();
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
});
afterAll(async () => {
  await w.db.close();
});

async function draftFor(reason: string, format: (typeof NOTE_FORMATS)[number] = "soap", change?: (d: Draft) => Draft): Promise<number> {
  const vid = await visitId(w, w.orgA, reason);
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  const model = getModel();
  let draft = await model.draft(visit.transcript, format);
  if (change) draft = change(structuredClone(draft));
  return (await within(w, w.orgA, (q) => storeDraft(q, doc, visit, format, draft, model.name))).noteId;
}

describe("drafting", () => {
  it("every line and fact of every recorded demo draft is found in its transcript, in every format", async () => {
    for (const v of Object.values(DEMO_VISITS)) {
      const org = v.key === "asthmaCheck" ? w.orgB : w.orgA;
      const who = await w.user(org, "clinician");
      const vid = await visitId(w, org, v.reason);
      const visit = await within(w, org, (q) => getVisit(q, vid));
      for (const format of NOTE_FORMATS) {
        const draft = await getModel().draft(visit.transcript, format);
        const r = await within(w, org, (q) => storeDraft(q, who, visit, format, draft, "test"));
        expect(r, `${v.key} ${format}`).toMatchObject({ untraced: 0, leftOut: 0 });
        const full = await within(w, org, (q) => getNote(q, r.noteId));
        expect(full.items.length).toBe(v.recorded.items.length);
        for (const i of full.items) {
          expect(i.source).toBe("transcript");
          expect(visit.transcript.slice(i.source_start, i.source_end)).toBe(i.source_words);
        }
      }
    }
  });

  it("marks a line whose words are not in the transcript, and a fact too", async () => {
    const id = await draftFor("Sore throat", "soap", (d) => {
      d.items.push({ section: "assessment", text: "Strep throat confirmed.", quote: "The strep test came back positive." });
      d.medications.push({
        name: "amoxicillin",
        doseValue: 500,
        doseUnit: "mg",
        route: "oral",
        frequency: "three times a day",
        quote: "start amoxicillin 500 milligrams",
      });
      return d;
    });
    const full = await within(w, w.orgA, (q) => getNote(q, id));
    expect(full.untraced).toBe(2);
    const bad = full.items.find((i) => i.text === "Strep throat confirmed.")!;
    expect(bad).toMatchObject({ source: "untraced", source_start: null, source_words: "The strep test came back positive." });
    expect(full.facts.medication.find((m) => m.name === "amoxicillin")!.source).toBe("untraced");
  });

  it("leaves out a typed fact that does not fit its contract instead of storing it loose", async () => {
    const vid = await visitId(w, w.orgA, "Sore throat");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    (draft.vitals as unknown[]).push({ kind: "mood", value: 5, value2: null, unit: "bpm", quote: "Your temperature is 99.1" });
    const r = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
    expect(r.leftOut).toBe(1);
  });

  it("the stand-in's rules only ever return sentences of the transcript, word for word", () => {
    const t =
      "Doctor: How are you?\nPatient: My ankle has hurt since Tuesday after a fall.\nDoctor: Your blood pressure is 118 over 76. I think this is a sprain. I will refer you to physical therapy. Let us follow up in two weeks.";
    const d = sortByRules(t, "soap");
    expect(d.items.length).toBeGreaterThan(3);
    for (const i of d.items) {
      expect(t).toContain(i.text);
      expect(i.quote).toBe(i.text);
    }
    expect(d.vitals).toEqual([{ kind: "blood_pressure", value: 118, value2: 76, unit: "mmHg", quote: "blood pressure is 118 over 76" }]);
    expect(d.planItems.map((p) => p.kind)).toEqual(["referral", "follow_up"]);
    expect(d.items.some((i) => i.text.endsWith("?"))).toBe(false);
  });
});

describe("signing", () => {
  it("is refused without the tick, for staff, and while a line is not found in the transcript", async () => {
    const id = await draftFor("Sore throat", "soap", (d) => {
      d.items.push({ section: "plan", text: "Start antibiotics.", quote: "I will prescribe antibiotics." });
      return d;
    });
    await expect(within(w, w.orgA, (q) => signNote(q, doc, id, false))).rejects.toThrow(/Tick the box/);
    await expect(within(w, w.orgA, (q) => signNote(q, staff, id, true))).rejects.toThrow(/Only a clinician/);
    await expect(within(w, w.orgA, (q) => signNote(q, doc, id, true))).rejects.toThrow(/not found in the transcript/);
    // The database refuses the same thing when the app's own check is skipped.
    await expect(
      within(w, w.orgA, (q) =>
        q("UPDATE notes SET status = 'signed', signed_by = $1, signed_at = now(), signed_hash = 'x' WHERE id = $2", [doc.id, id]),
      ),
    ).rejects.toThrow(/not found in the transcript cannot be signed/);
    expect((await within(w, w.orgA, (q) => getNote(q, id))).note.status).toBe("draft");
  });

  it("an edited line becomes the clinician's own, and then the note can be signed", async () => {
    const id = await draftFor("Sore throat", "soap", (d) => {
      d.items.push({ section: "plan", text: "Start antibiotics.", quote: "I will prescribe antibiotics." });
      return d;
    });
    let full = await within(w, w.orgA, (q) => getNote(q, id));
    const bad = full.items.find((i) => i.source === "untraced")!;
    await expect(within(w, w.orgA, (q) => editItem(q, staff, bad.id, "x"))).rejects.toThrow(/Only a clinician/);
    await within(w, w.orgA, (q) => editItem(q, doc, bad.id, "No antibiotics needed."));
    await within(w, w.orgA, (q) => addItem(q, doc, id, "plan", "Patient agrees with the plan."));
    full = await within(w, w.orgA, (q) => getNote(q, id));
    expect(full.untraced).toBe(0);
    expect(full.items.find((i) => i.id === bad.id)).toMatchObject({
      text: "No antibiotics needed.",
      source: "clinician",
      edited_by: doc.id,
    });
    await within(w, w.orgA, (q) => signNote(q, doc, id, true));
    full = await within(w, w.orgA, (q) => getNote(q, id));
    expect(full.note).toMatchObject({ status: "signed", signed_by: doc.id });
    expect(full.note.signed_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("a signed note cannot be changed: not by the app, and not by a direct write to the database", async () => {
    const id = await draftFor("Diabetes");
    await within(w, w.orgA, (q) => signNote(q, doc, id, true));
    const full = await within(w, w.orgA, (q) => getNote(q, id));
    const item = full.items[0];
    await expect(within(w, w.orgA, (q) => editItem(q, doc, item.id, "changed"))).rejects.toThrow(/signed note cannot be changed/);
    await expect(within(w, w.orgA, (q) => removeItem(q, doc, item.id))).rejects.toThrow(/signed note cannot be changed/);
    await expect(within(w, w.orgA, (q) => signNote(q, doc, id, true))).rejects.toThrow(/already signed/);
    for (const sql of [
      `UPDATE note_items SET text = 'changed' WHERE id = ${item.id}`,
      `DELETE FROM note_items WHERE id = ${item.id}`,
      `INSERT INTO note_items (org_id, note_id, section, position, text, source) VALUES (${w.orgA}, ${id}, 'plan', 99, 'added later', 'clinician')`,
      `UPDATE medications SET dose_value = 1 WHERE note_id = ${id}`,
      `DELETE FROM problems WHERE note_id = ${id}`,
      `UPDATE notes SET signed_hash = 'other' WHERE id = ${id}`,
      `UPDATE notes SET status = 'draft', signed_by = NULL, signed_at = NULL, signed_hash = NULL WHERE id = ${id}`,
      `DELETE FROM notes WHERE id = ${id}`,
    ]) {
      await expect(
        within(w, w.orgA, (q) => q(sql)),
        sql,
      ).rejects.toThrow(/signed note cannot be (changed|removed)/);
      await expect(w.db.q(sql), `as the app's own login: ${sql}`).rejects.toThrow(/signed note cannot be (changed|removed)/);
    }
    expect((await within(w, w.orgA, (q) => getNote(q, id))).items[0].text).toBe(item.text);
  });

  it("a correction is a new version; the earlier one stays in force until the new one is signed", async () => {
    const id = await draftFor("knee");
    await within(w, w.orgA, (q) => signNote(q, doc, id, true));
    await expect(within(w, w.orgA, (q) => amendNote(q, staff, id))).rejects.toThrow(/Only a clinician/);
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, id));
    await expect(within(w, w.orgA, (q) => amendNote(q, doc, id))).rejects.toThrow(/already in draft/);
    let a = await within(w, w.orgA, (q) => getNote(q, id)),
      b = await within(w, w.orgA, (q) => getNote(q, next));
    expect(a.note.status).toBe("signed");
    expect(b.note).toMatchObject({ status: "draft", version: a.note.version + 1 });
    expect(b.items.map((i) => i.text)).toEqual(a.items.map((i) => i.text));
    expect(b.facts.planItem.length).toBe(a.facts.planItem.length);
    await within(w, w.orgA, (q) => addItem(q, doc, next, "plan", "Correction: follow up in three weeks."));
    await within(w, w.orgA, (q) => signNote(q, doc, next, true));
    a = await within(w, w.orgA, (q) => getNote(q, id));
    b = await within(w, w.orgA, (q) => getNote(q, next));
    expect([a.note.status, b.note.status]).toEqual(["replaced", "signed"]);
    expect(a.note.signed_hash).not.toBe(b.note.signed_hash);
  });
});
