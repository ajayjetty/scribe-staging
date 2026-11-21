/** Who may give each yes, and that a yes must be said. What each yes guards is tested where it is used (notes, paperwork, output). */
import { describe, expect, it } from "vitest";
import { fingerprint, mayApprove, requireApproval } from "../server/approvals";

describe("approvals", () => {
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
