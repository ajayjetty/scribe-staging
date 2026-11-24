/**
 * One made-up example of each piece of paperwork, produced by the real flow and kept in docs/examples/.
 * These tests pin what each document must contain, and fail if the files on disk have gone stale
 * (fix with: npm run build-examples).
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildExamples } from "../scripts/build-examples";

let ex: Record<string, string>;
beforeAll(async () => {
  ex = await buildExamples();
});

/** The rows of the "every blank" table, by blank. */
const blanks = (md: string): Record<string, { value: string; source: string; from: string }> =>
  Object.fromEntries(
    [...md.matchAll(/^\| `(\[[^\]]+\])` \| (.*?) \| (\w+) \| (.*) \|$/gm)].map((m) => [m[1], { value: m[2], source: m[3], from: m[4] }]),
  );
const documentText = (md: string): string => md.split("```text\n")[1].split("\n```")[0];

describe("examples", () => {
  it("the files in docs/examples are exactly what the code produces today", () => {
    expect(Object.keys(ex).sort()).toEqual([
      "billing-code-suggestions.md",
      "from-audio.md",
      "more-documents.md",
      "note-formats.md",
      "patient-visit-summary.md",
      "prior-authorization-letter.md",
      "referral-letter.md",
      "signed-note.md",
    ]);
    for (const [name, text] of Object.entries(ex)) expect(readFileSync(`docs/examples/${name}`, "utf8"), name).toBe(text);
  });

  it("every example says it is made up and that the clinician signs", () => {
    for (const [name, text] of Object.entries(ex)) {
      expect(text, name).toContain("Everything on this page is made up");
      expect(text, name).toContain("The clinician reviews and signs every note");
    }
  });

  it("from audio: a recording through the stand-in, and a caption file with speakers named and the time each line was said", () => {
    const md = ex["from-audio.md"];
    expect(md).toContain("**stand-in (not speech recognition)**");
    expect(md).toContain("not speech");
    expect(md).toContain("- Faint wheeze at the end of breathing out on both sides.");
    expect(md).toContain("Patient: My ankle has hurt since Tuesday after a fall.");
    expect(md).toContain("| 1:12 | Clinician: Your blood pressure is 118 over 76. I think this is a sprain. |");
    expect(md).toContain("| 2:03 | Clinician: Let us follow up in two weeks. |");
    expect(md).toContain("| 0:05 | Patient: My ankle has hurt since Tuesday after a fall. |");
    expect(md).toContain("The stand-in has no recording for this made-up call, so it drafts nothing from it");
  });

  it("the other kinds of document: each filled from the signed note, with what is left for a person named", () => {
    const md = ex["more-documents.md"];
    for (const h of [
      "## Work or school note",
      "## Results letter",
      "## Medical equipment order",
      "## Lab requisition",
      "## Request for records",
    ])
      expect(md).toContain(h);
    expect(md).toContain("Jordan Avery (demo) was seen at our office on 2026-11-20.");
    expect(md).toContain("Left for a person to type: `[Return Date]`, `[Activity Limits]`.");
    expect(md).toContain("Kidney function blood test before the next visit"); // the lab requisition's test, from the clinician's words
    expect(md).toContain("A1c 7.1 percent on last week's lab."); // the results letter carries the exam and results lines
    expect(md).toContain("Left for a person to type: `[Equipment Ordered]`, `[Length of Need]`.");
    expect(md).toContain("Left for a person to type: `[Records Held By]`, `[Records Requested]`.");
    expect(md.match(/Nothing is left for a person to type\./g)).toHaveLength(2);
  });

  it("the specialty formats: five of them, each with all four of its own sections filled", () => {
    const md = ex["note-formats.md"];
    for (const h of [
      "## Primary care visit",
      "## Behavioural health session",
      "## Orthopedic visit",
      "## Pediatric visit",
      "## Physical therapy visit",
    ])
      expect(md).toContain(h);
    expect(md).toContain("**Plan of care**\n\n- MRI of the right knee without contrast.");
    expect(md).toContain("**Musculoskeletal exam and imaging**\n\n- Small amount of swelling in the right knee.");
    expect(md).not.toMatch(/\*\*\n\n\n/); // no empty section
  });

  it("the signed note: every line from the transcript, with its words", () => {
    const rows = [...ex["signed-note.md"].matchAll(/^\| (.+?) \| (\w+) \| (.+) \|$/gm)].filter((m) => m[2] !== "Source");
    expect(rows.length).toBe(13);
    const transcript = documentText(ex["signed-note.md"]);
    for (const r of rows) {
      expect(r[2]).toBe("transcript");
      expect(transcript).toContain(r[3]);
    }
    for (const s of ["**Subjective**", "**Objective**", "**Assessment**", "**Plan**"]) expect(ex["signed-note.md"]).toContain(s);
  });

  it("the referral letter: who it goes to and why come from the clinician's own words in the signed note", () => {
    const md = ex["referral-letter.md"],
      b = blanks(md),
      text = documentText(md);
    expect(Object.keys(b)).toHaveLength(18);
    expect(b["[Referred To]"]).toMatchObject({ value: "Orthopedics", source: "note" });
    expect(b["[Referred To]"].from).toContain("refer you to orthopedics");
    expect(b["[Reason for Referral]"].value).toBe("Evaluation of the right knee");
    expect(b["[Patient Name]"]).toEqual({ value: "Casey Brook (demo)", source: "record", from: "`patients.given_name, family_name`" });
    expect(text).toContain("To: Orthopedics");
    expect(text).toContain("Tender along the inner joint line.");
    expect(text).toContain("naproxen, 500 mg, oral, twice a day");
    expect(text).toContain("Dr. Robin Vale, MD");
    expect(text).not.toMatch(/\[[A-Z][^\]]*\]/);
    expect(md).toContain("Status: approved, by Dr. Robin Vale.");
  });

  it("the prior-authorization letter: the service, the insurer and the clinical summary each have a source", () => {
    const md = ex["prior-authorization-letter.md"],
      b = blanks(md),
      text = documentText(md);
    expect(Object.keys(b)).toHaveLength(14);
    expect(b["[Service Requested]"]).toMatchObject({ value: "MRI of the right knee without contrast", source: "note" });
    expect(b["[Service Requested]"].from).toContain("Your insurer will need a prior authorization for that");
    expect(b["[Insurer]"]).toEqual({ value: "Example Health Plan", source: "record", from: "`patients.insurer_name`" });
    expect(b["[Member ID]"].value).toBe("EX-000112");
    expect(b["[Clinical Summary]"].source).toBe("note");
    expect(text).toContain("To: Example Health Plan");
    expect(text).toContain("Completed four weeks of physical therapy.");
    expect(text).toContain("Clinician is concerned about a tear of the medial meniscus.");
    expect(text).not.toMatch(/\[[A-Z][^\]]*\]/);
    expect(Object.values(b).every((f) => ["record", "note"].includes(f.source))).toBe(true);
  });

  it("the patient visit summary: assessment, plan, medications and follow up, and nothing the note does not say", () => {
    const md = ex["patient-visit-summary.md"],
      b = blanks(md),
      text = documentText(md);
    expect(Object.keys(b)).toHaveLength(10);
    expect(b["[Plain Summary]"].source).toBe("note");
    expect(b["[Medications]"].value).toBe(
      "metformin, 1000 mg, oral, twice a day<br>lisinopril, current 10 mg, new 20 mg, oral, once a day",
    );
    expect(b["[Follow Up]"]).toMatchObject({ value: "Follow up in three months", from: "I will see you again in three months." });
    expect(text).toContain("For: Morgan Delacroix (demo)");
    expect(text).toContain("Increase lisinopril to 20 mg once a day.");
    // History and exam lines stay out of the patient's summary.
    expect(text).not.toContain("A1c");
    expect(text).not.toContain("Weight 198");
    expect(text).toContain("If anything here is unclear or looks wrong, call us at 555-0100.");
  });

  it("billing codes: shown as suggestions, each with the words of the signed note it came from", () => {
    const md = ex["billing-code-suggestions.md"];
    expect(md).toContain("These are suggestions only");
    const rows = [...md.matchAll(/^\| ([A-Z][0-9A-Z.]+) \| (.+?) \| "(.+?)" \| (.+?) \| (\w+) \|$/gm)].map((m) => ({
      code: m[1],
      words: m[3],
      line: m[4],
      state: m[5],
    }));
    expect(rows.map((r) => r.code)).toEqual(["E11.9", "I10", "M25.561", "J02.9"]);
    for (const r of rows) {
      expect(r.state).toBe("suggested");
      expect(r.line).toContain(r.words);
    }
    // Nothing is suggested from the history or the plan: "cough" in the history of another visit is not an assessment.
    expect(md).not.toContain("R05.9");
  });
});
