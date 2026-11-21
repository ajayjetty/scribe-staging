import { describe, expect, it } from "vitest";
import { locate } from "../server/provenance";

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
