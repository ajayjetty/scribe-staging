/** A real model's answer is never trusted: these tests feed the model path a made-up answer and check what code keeps. No key, no network. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { visitId, within, world, type World } from "./helpers";
import { draftPrompt, isLocalUrl, llmModel } from "../server/model/llm";
import { draftSchema } from "../server/model/types";
import { getNote, getVisit, storeDraft } from "../server/notes";
import { makeDocx } from "../server/docxBuild";
import { extractText } from "../server/engine/readFile";

let w: World;
beforeAll(async () => { w = await world(); });
afterAll(async () => { await w.db.close(); });

describe("a model's draft", () => {
  it("keeps what the transcript supports and marks what it does not", async () => {
    const answer = {
      items: [
        { section: "subjective", text: "Sore throat for three days.", quote: "my throat has been sore for about three days" },
        { section: "objective", text: "Temperature 101.4.", quote: "Your temperature is 101.4" },
        { section: "no_such_section", text: "Rapid strep test negative.", quote: "it came back negative" },
      ],
      medications: [], vitals: [{ kind: "temperature", value: 101.4, value2: null, unit: "F", quote: "Your temperature is 101.4" }], problems: [], planItems: [],
    };
    const model = llmModel("fake", true, async (_s, _u, schema) => schema.parse(answer));
    const who = await w.user(w.orgA, "clinician");
    const vid = await visitId(w, w.orgA, "Sore throat");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const r = await within(w, w.orgA, async (q) => storeDraft(q, who, visit, "soap", await Promise.resolve(answer as never), model.name));
    const full = await within(w, w.orgA, (q) => getNote(q, r.noteId));
    expect(full.items.map((i) => [i.section, i.source])).toEqual([["subjective", "transcript"], ["objective", "untraced"], ["subjective", "transcript"]]);
    expect(full.facts.vital[0].source).toBe("untraced");
    expect(r.untraced).toBe(2);
    expect(full.note.drafted_by).toBe("fake");
  });

  it("the prompt tells the model to copy exact words and never to advise or diagnose", () => {
    const p = draftPrompt("Patient: made up words.", "dap");
    expect(p.system).toMatch(/exact words/);
    expect(p.system).toMatch(/no medical advice and make no diagnosis/);
    expect(p.user).toContain("- data: Data");
    expect(p.user).toContain("Patient: made up words.");
  });

  it("an answer that does not fit the shape is refused whole", () => {
    expect(draftSchema.safeParse({ items: [{ section: "plan", text: "x" }] }).success).toBe(false);
  });

  it("knows a model on this machine or network from one outside", () => {
    for (const u of ["http://localhost:11434/v1", "http://127.0.0.1:8080", "http://10.0.0.5/v1", "http://192.168.1.20:1234/v1", "http://ollama:11434/v1"]) expect(isLocalUrl(u), u).toBe(true);
    for (const u of ["https://api.example.com/v1", "http://8.8.8.8/v1", "not a url"]) expect(isLocalUrl(u), u).toBe(false);
  });
});

describe("reading an uploaded transcript", () => {
  it("reads text and Word files, and refuses what it cannot read in plain words", async () => {
    expect(await extractText("visit.txt", "text/plain", Buffer.from("Patient: made up.\n"))).toBe("Patient: made up.");
    const docx = makeDocx([{ text: "Clinician: made up line one." }, { text: "Patient: made up line two." }]);
    expect(await extractText("visit.docx", undefined, docx)).toBe("Clinician: made up line one.\n\nPatient: made up line two.");
    await expect(extractText("visit.doc", undefined, Buffer.from("x"))).rejects.toThrow(/older Word file/);
    await expect(extractText("visit.pdf", "application/pdf", Buffer.from([0, 1, 2, 3, 0, 0, 7]))).rejects.toThrow(/not a readable PDF/);
    await expect(extractText("visit.png", "image/png", Buffer.from("x"))).rejects.toThrow(/not a file type Scribe reads/);
  });
});
