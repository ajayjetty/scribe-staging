/** N2: every known issue says what happens, how often (or that it is unknown), and what to do. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("KNOWN_ISSUES.md", () => {
  it("every issue has a non-empty 'How often' and 'What to do'", () => {
    const issues = readFileSync("KNOWN_ISSUES.md", "utf8")
      .split("\n")
      .filter((l) => l.startsWith("- **"));
    expect(issues.length).toBeGreaterThan(30);
    for (const line of issues)
      expect(line.slice(0, 60)).toBe(line.match(/^.+\*\*How often:\*\* .+\. \*\*What to do:\*\* .+\.$/)?.[0].slice(0, 60));
  });
});
