/** The evaluation set is what it says it is, the scorer catches what it should, and the committed baseline is current. */
import { describe, expect, it } from "vitest";
import { scoreDraft } from "../eval/score";
import { EVAL_KINDS, EVAL_VISITS } from "../eval/visits";
import { runEval } from "../scripts/eval";
import { llmModel } from "../server/model/llm";
import { standinModel } from "../server/model/standin";
import { locate } from "../server/provenance";
import type { Draft } from "../server/model/types";

/** A draft that carries exactly what the visit expects, each with words that are in the transcript. */
function perfect(v: (typeof EVAL_VISITS)[number]): Draft {
  const q = v.expected.assessmentWords;
  return {
    items: [{ section: "assessment", text: q, quote: q }],
    vitals: v.expected.vitals.map((e) => ({
      kind: e.kind,
      value: e.value,
      value2: e.value2 ?? null,
      unit: "bpm" as const,
      quote: v.transcript.split("\n").find((l) => l.includes(String(e.value)))!,
    })),
    medications: v.expected.medications.map((e) => ({
      name: e.name,
      doseValue: e.doseValue ?? null,
      doseUnit: null,
      route: null,
      frequency: null,
      quote: v.transcript.match(new RegExp(e.name, "i"))![0],
    })),
    problems: [],
    planItems: v.expected.planKinds.map((k) => ({ kind: k, description: k, target: null, quote: q })),
  };
}

describe("the evaluation set", () => {
  it("is 40 made-up visits: 5 of each of 8 kinds, all different", () => {
    expect(EVAL_KINDS).toHaveLength(8);
    expect(EVAL_VISITS).toHaveLength(40);
    for (const k of EVAL_KINDS) expect(EVAL_VISITS.filter((v) => v.kind === k)).toHaveLength(5);
    expect(new Set(EVAL_VISITS.map((v) => v.id)).size).toBe(40);
    expect(new Set(EVAL_VISITS.map((v) => v.transcript)).size).toBe(40);
  });
  it("every expected fact is really said in its transcript", () => {
    for (const v of EVAL_VISITS) {
      expect(locate(v.expected.assessmentWords, v.transcript), v.id).not.toBeNull();
      for (const e of v.expected.vitals) {
        expect(v.transcript, v.id).toContain(String(e.value));
        if (e.value2) expect(v.transcript, v.id).toContain(` over ${e.value2}`);
      }
      for (const e of v.expected.medications) {
        expect(v.transcript.toLowerCase(), v.id).toContain(e.name);
        if (e.doseValue && e.doseValue > 4) expect(v.transcript, v.id).toContain(String(e.doseValue));
      }
    }
  });
});

describe("the scorer", () => {
  it("gives a draft that carries everything, with real source words, a clean score on every visit", () => {
    for (const v of EVAL_VISITS) expect(scoreDraft(v, perfect(v)), v.id).toMatchObject({ untraced: 0, missed: 0, invented: 0 });
  });
  it("counts a line whose words were never said, a missed fact, and a made-up vital and medicine", () => {
    const v = EVAL_VISITS.find((x) => x.id === "headache-1")!;
    const d = perfect(v);
    d.items.push({ section: "plan", text: "Start a daily preventive medicine.", quote: "I will start you on a preventive medicine." });
    d.vitals.push({ kind: "temperature", value: 101.3, value2: null, unit: "F", quote: "Your blood pressure is 118 over 76." });
    d.medications.push({
      name: "sumatriptan",
      doseValue: 50,
      doseUnit: "mg",
      route: "oral",
      frequency: null,
      quote: "What do you take for it?",
    });
    d.planItems = d.planItems.filter((p) => p.kind !== "follow_up");
    const s = scoreDraft(v, d);
    expect(s).toMatchObject({ untraced: 1, missed: 1, invented: 2 });
    expect(s.missedList).toEqual(["plan follow_up"]);
    expect(s.inventedList).toEqual(["vital temperature 101.3", "medication sumatriptan"]);
  });
  it("does not count an assessment line that points somewhere else in the transcript", () => {
    const v = EVAL_VISITS.find((x) => x.id === "low_back_pain-1")!;
    const d = perfect(v);
    d.items = [{ section: "assessment", text: "Low back strain.", quote: "Tell me about your back." }];
    expect(scoreDraft(v, d).missedList).toContain("assessment");
  });
});

describe("running the evaluation", () => {
  it("with the stand-in drafts none of the 40 visits and says so: it has no recording for them and does not pretend", async () => {
    const r = await runEval(standinModel());
    expect(r.failed).toBe(40);
    expect(r.total.lines).toBe(0);
  });

  it("with a model, totals every visit and counts a visit that fails separately from the table", async () => {
    let n = 0;
    const model = llmModel("fake", false, async (_s, user, schema) => {
      if (++n === 3) throw new Error("made-up failure");
      const said = user.split("<transcript>\n")[1].split("\n")[1];
      return schema.parse({
        items: [{ section: "subjective", text: said, quote: said.split(": ")[1] }],
        medications: [],
        vitals: [],
        problems: [],
        planItems: [],
      });
    });
    const r = await runEval(model);
    expect(r.failed).toBe(1);
    expect(r.total.lines).toBe(39);
    expect(r.total.untraced).toBe(0);
    expect(r.total.missed).toBe(r.total.expected); // one history line carries none of the expected facts
    expect(r.table).toContain("| **all 40 visits** | 39 | 0.0% |");
  });
});
