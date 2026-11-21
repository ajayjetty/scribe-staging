import { describe, expect, it } from "vitest";
import { locate, unusedClinicianSentences } from "../server/provenance";
import { DEMO_VISITS } from "../server/demo/visits";

const T = "Clinician: Your blood pressure today is 126 over 80.\nPatient: It swells up by the evening\n  most days. I said “no” to that.";

describe("where the words came from", () => {
  it("finds exact words and gives their place", () => {
    const s = locate("126 over 80", T)!;
    expect(T.slice(s.start, s.end)).toBe("126 over 80");
  });
  it("finds words across a line break, in another case, and with plain quote marks", () => {
    const s = locate("it swells up by the evening most days", T)!;
    expect(T.slice(s.start, s.end)).toBe("It swells up by the evening\n  most days");
    expect(locate('I said "no" to that', T)).not.toBeNull();
  });
  it("does not find words that were never said, however close", () => {
    expect(locate("126 over 90", T)).toBeNull();
    expect(locate("blood pressure is high", T)).toBeNull();
    expect(locate("It swells up by the morning", T)).toBeNull();
  });
  it("does not accept an empty or tiny quote as a source", () => {
    for (const q of ["", "  ", "a", null, undefined]) expect(locate(q, T)).toBeNull();
  });
});

describe("what the note left out", () => {
  const t =
    "Clinician: How are you?\nPatient: My ankle hurts a lot today.\nClinician: Your ankle is swollen on the outside. I will order an x-ray of the ankle. Okay.\nClinician: Please keep it raised tonight.";
  it("lists the clinician's statements that no line of the note points at, with their place", () => {
    const xray = locate("I will order an x-ray of the ankle.", t)!;
    const left = unusedClinicianSentences(t, [xray], "Clinician");
    expect(left.map((l) => l.text)).toEqual(["Your ankle is swollen on the outside.", "Please keep it raised tonight."]);
    for (const l of left) expect(t.slice(l.start, l.end)).toBe(l.text);
  });
  it("skips questions, short remarks and everything the patient said", () => {
    const all = unusedClinicianSentences(t, [], "Clinician").map((l) => l.text);
    expect(all).not.toContain("How are you?");
    expect(all).not.toContain("Okay.");
    expect(all.some((x) => x.includes("My ankle hurts"))).toBe(false);
  });
  it("who the clinician is is a stored choice, never a guess: with no choice nothing is listed, and the choice decides whose statements are", () => {
    expect(unusedClinicianSentences(t, [], null)).toEqual([]);
    expect(unusedClinicianSentences(t, [], undefined)).toEqual([]);
    // Told the patient's label is the clinician, it lists that speaker's line and none of the other's.
    expect(unusedClinicianSentences(t, [], "Patient").map((l) => l.text)).toEqual(["My ankle hurts a lot today."]);
    // A label that happens to contain the word is not the label.
    expect(unusedClinicianSentences("Lead clinician: Your ankle is swollen on the outside.", [], "clinician")).toEqual([]);
    expect(unusedClinicianSentences("Dr. Vale: Your ankle is swollen on the outside.", [], "Dr. Vale").map((l) => l.text)).toEqual([
      "Your ankle is swollen on the outside.",
    ]);
  });
  it("on the made-up knee visit, every clinician statement of substance is used by the recorded draft except the greeting and the examination lead-in", () => {
    const v = DEMO_VISITS.kneePain;
    const used = [
      ...v.recorded.items,
      ...v.recorded.medications,
      ...v.recorded.vitals,
      ...v.recorded.problems,
      ...v.recorded.planItems,
    ].map((i) => locate(i.quote, v.transcript)!);
    expect(unusedClinicianSentences(v.transcript, used, "Clinician").map((l) => l.text)).toEqual([
      "Hi, good to see you again.",
      "Let me examine it.",
    ]);
  });
});
