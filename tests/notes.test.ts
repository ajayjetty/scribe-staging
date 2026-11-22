/** The note: every line traced, nothing final without a clinician's yes, and a signed note that cannot be changed. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { DEMO_VISITS } from "../server/demo/visits";
import { NOTE_FORMATS } from "../server/kinds";
import { getModel } from "../server/model";
import { StandinCannot, standinModel } from "../server/model/standin";
import { addItem, amendNote, editItem, getNote, removeItem, signNote, storeDraft, type User } from "../server/notes";
import { getVisit } from "../server/visits";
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

  it("a line or typed fact with a figure its real source words do not hold is marked, and blocks signing", async () => {
    const said = "My throat has been sore for about three days and it hurts to swallow.";
    const id = await draftFor("Sore throat", "soap", (d) => {
      d.items.push({ section: "subjective", text: "Sore throat for 9 days.", quote: said });
      d.vitals.push({ kind: "heart_rate", value: 140, value2: null, unit: "bpm", quote: said });
      return d;
    });
    const full = await within(w, w.orgA, (q) => getNote(q, id));
    expect(full.untraced).toBe(2);
    expect(full.items.find((i) => i.text === "Sore throat for 9 days.")).toMatchObject({ source: "untraced", source_words: said });
    expect(full.facts.vital.find((v) => Number(v.value) === 140)!.source).toBe("untraced");
    await expect(within(w, w.orgA, (q) => signNote(q, doc, id, true))).rejects.toThrow(/not found in the transcript/);
  });

  it("leaves out a typed fact that does not fit its contract instead of storing it loose", async () => {
    const vid = await visitId(w, w.orgA, "Sore throat");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    (draft.vitals as unknown[]).push({ kind: "mood", value: 5, value2: null, unit: "bpm", quote: "Your temperature is 99.1" });
    const r = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
    expect(r.leftOut).toBe(1);
  });

  it("the stand-in drafts only what was recorded for a demo visit: any other transcript is refused in plain words, and so is a note it has no codes recorded for", async () => {
    const other =
      "Doctor: How are you?\nPatient: My ankle has hurt since Tuesday after a fall.\nDoctor: I think this is a sprain. Let us follow up in two weeks.";
    await expect(standinModel().draft(other, "soap")).rejects.toThrow(StandinCannot);
    await expect(standinModel().draft(other, "soap")).rejects.toThrow(
      /is not a model\. It can only replay what was recorded for the made-up demo visits/,
    );
    await expect(standinModel().codes(["Ankle sprain."], [])).rejects.toThrow(/nothing recorded for this note's assessment/);
    // One changed word in a demo transcript is a different transcript: there is no "close enough".
    const knee = (await import("../server/demo/visits")).DEMO_VISITS.kneePain.transcript;
    await expect(standinModel().draft(knee.replace("six weeks", "seven weeks"), "soap")).rejects.toThrow(StandinCannot);
    // The same words laid out with different line breaks and spacing are the same transcript.
    expect((await standinModel().draft(knee.split("\n").join("  \n\n"), "soap")).items).toHaveLength(13);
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
      ).rejects.toThrow(/signed note cannot be (changed|removed)|permission denied/); // a delete is stopped earlier still: the app's role may not delete at all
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
