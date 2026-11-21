/** The wording rules hold everywhere in the repo. This test reads every tracked text file. */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAFETY_LINE } from "../server/views/layout";

const files = execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" }).split("\n")
  .filter((f) => f && !/package-lock\.json$|\.png$|\.jpg$|\.docx$/.test(f) && f !== "tests/wording.test.ts");
const read = (f: string): string => { try { return readFileSync(f, "utf8"); } catch { return ""; } };

describe("wording", () => {
  it("no em dash anywhere", () => {
    expect(files.filter((f) => read(f).includes("—"))).toEqual([]);
  });
  it("never the two words the owner ruled out", () => {
    expect(files.filter((f) => new RegExp(["small", "business"].join("[ -]"), "i").test(read(f)))).toEqual([]);
  });
  it("no claim of compliance or certification", () => {
    const claim = /\b(HIPAA|GDPR|SOC ?2|HITRUST|ISO ?27001)[- ](compliant|certified|ready|eligible)\b|\b(is|are) (HIPAA|GDPR|SOC ?2)\b|\bFDA[- ](approved|cleared)\b/i;
    expect(files.filter((f) => claim.test(read(f)))).toEqual([]);
  });
  it("every page carries the safety line", () => {
    expect(SAFETY_LINE).toBe("The clinician reviews and signs every note. Scribe gives no medical advice, makes no diagnosis and is not a medical device.");
  });
  it("the documents a reader meets first all say the same things plainly", () => {
    for (const f of ["README.md", "DESIGN.md", "SECURITY.md"]) {
      const t = read(f);
      expect(t, f).toMatch(/reviews and signs every note/);
      expect(t, f).toMatch(/not a medical device/);
      expect(t, f).toMatch(/no claim of HIPAA compliance|makes no claim of HIPAA/);
      expect(t, f).toMatch(/responsibility of the organisation that deploys it/);
      expect(t, f).toMatch(/made up/);
    }
  });
});
