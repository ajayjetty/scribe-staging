/** Scoring one draft against one evaluation visit. Pure: no database, no model. */
import { figuresNotIn, locate } from "../server/provenance";
import type { Draft } from "../server/model/types";
import type { EvalVisit } from "./visits";

export type Score = {
  lines: number;
  untraced: number;
  expected: number;
  missed: number;
  facts: number;
  invented: number;
  missedList: string[];
  inventedList: string[];
};

const has = (text: string, n: number): boolean => new RegExp(`(^|[^0-9.])${String(n).replace(".", "\\.")}([^0-9]|$)`).test(text);

export function scoreDraft(v: EvalVisit, d: Draft): Score {
  const t = v.transcript,
    low = t.toLowerCase();
  const all = [...d.items, ...d.medications, ...d.vitals, ...d.problems, ...d.planItems];
  const claimOf = (x: (typeof all)[number]): string =>
    Object.entries(x)
      .filter(([k, v]) => k !== "quote" && !k.startsWith("newDose") && v != null)
      .map(([, v]) => v)
      .join(" ");
  const untraced = all.filter((x) => !locate(x.quote, t) || figuresNotIn(claimOf(x), x.quote).length).length;

  const missedList: string[] = [];
  for (const e of v.expected.vitals)
    if (!d.vitals.some((x) => x.kind === e.kind && x.value === e.value && (e.value2 === undefined || x.value2 === e.value2)))
      missedList.push(`vital ${e.kind} ${e.value}${e.value2 ? `/${e.value2}` : ""}`);
  for (const e of v.expected.medications)
    if (
      !d.medications.some(
        (x) =>
          x.name.toLowerCase().includes(e.name) &&
          (e.doseValue === undefined || x.doseValue === e.doseValue || x.newDoseValue === e.doseValue),
      )
    )
      missedList.push(`medication ${e.name}${e.doseValue ? ` ${e.doseValue}` : ""}`);
  for (const k of v.expected.planKinds) if (!d.planItems.some((x) => x.kind === k)) missedList.push(`plan ${k}`);
  // The assessment counts only when some line or problem points at the clinician's own assessment words.
  const span = locate(v.expected.assessmentWords, t)!;
  const pointsAt = (q: string): boolean => {
    const s = locate(q, t);
    return !!s && s.start < span.end && s.end > span.start;
  };
  if (![...d.items, ...d.problems].some((x) => pointsAt(x.quote))) missedList.push("assessment");
  const expected = v.expected.vitals.length + v.expected.medications.length + v.expected.planKinds.length + 1;

  // Made up: a vital whose number is nowhere in the transcript, or a medicine whose name is nowhere in it.
  const inventedList: string[] = [];
  for (const x of d.vitals)
    if (!has(t, x.value) || (x.value2 != null && !has(t, x.value2))) inventedList.push(`vital ${x.kind} ${x.value}`);
  for (const x of d.medications) {
    const name = x.name.toLowerCase();
    // A medicine counts as made up when its name is nowhere in the transcript. A dose counts as made up when it is
    // not in the words this line itself quotes from the transcript. A visit can rightly state two doses of one
    // medicine (the current one and the new one); each is judged against its own source words.
    if (!low.includes(name.split(" ")[0])) inventedList.push(`medication ${x.name}`);
    else if (x.doseValue != null && (!locate(x.quote, t) || figuresNotIn(String(x.doseValue), x.quote).length))
      inventedList.push(`dose ${x.name} ${x.doseValue}`);
    else if (x.newDoseValue != null && (!locate(x.newDoseQuote, t) || figuresNotIn(String(x.newDoseValue), x.newDoseQuote).length))
      inventedList.push(`new dose ${x.name} ${x.newDoseValue}`);
  }
  return {
    lines: all.length,
    untraced,
    expected,
    missed: missedList.length,
    facts: d.vitals.length + d.medications.length,
    invented: inventedList.length,
    missedList,
    inventedList,
  };
}

export const percent = (n: number, of: number): string => (of ? `${((100 * n) / of).toFixed(1)}%` : "n/a");
