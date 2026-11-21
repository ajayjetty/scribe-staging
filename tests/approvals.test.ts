/** The list of things that need a person's yes is closed. Changing it means changing this test, on purpose. */
import { describe, expect, it } from "vitest";
import { APPROVALS, fingerprint, mayApprove, requireApproval } from "../server/approvals";

describe("approvals", () => {
  it("is exactly these four, with these roles", () => {
    expect(Object.fromEntries(Object.entries(APPROVALS).map(([k, v]) => [k, v.who]))).toEqual({
      sign_note: ["clinician"],
      approve_document: ["clinician"],
      export_document: ["clinician", "staff", "admin"],
      export_note: ["clinician", "staff"],
    });
  });
  it("staff and admins can never sign a note or approve a document", () => {
    for (const role of ["staff", "admin"] as const) {
      expect(mayApprove("sign_note", role)).toBe(false);
      expect(mayApprove("approve_document", role)).toBe(false);
      expect(() => requireApproval("sign_note", role, true)).toThrow(/Only a clinician/);
    }
  });
  it("a clinician's yes must be said: the tick is required", () => {
    expect(() => requireApproval("sign_note", "clinician", false)).toThrow(/Tick the box/);
    expect(() => requireApproval("sign_note", "clinician", true)).not.toThrow();
  });
  it("a fingerprint changes when what was approved changes", () => {
    expect(fingerprint({ a: 1 })).toBe(fingerprint({ a: 1 }));
    expect(fingerprint({ a: 1 })).not.toBe(fingerprint({ a: 2 }));
  });
});
