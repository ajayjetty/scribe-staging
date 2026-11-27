/**
 * Measure the configured Anthropic model on every AI flow, on made-up data, with a hard spending limit:
 *   npm run eval:capped -- <limit in US dollars> <input $ per million> <output $ per million> <run name> [most calls this run] [one visit kind]
 *
 * With a visit kind (for example blood_pressure_follow_up) only that kind's visits are run, with no negative cases.
 *
 * In order: the 8 "must not happen" cases, the 40 evaluation visits drafted as SOAP, then for each drafted visit the
 * plain-language rewrite of its assessment and plan, and code suggestions from its assessment. The rewrite and the
 * codes are sent exactly the lines the app sends (plainSourceLines, codeSourceLines) and judged by the app's own rules.
 *
 * Every request is counted at the network. A request is sent only if what was spent so far, plus the most that
 * one more request could cost (its input estimate and its full output allowance), stays inside the limit. Each
 * answer is saved as it arrives, so a run can be scored again, or continued, without paying twice.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { judge } from "../eval/criteria";
import { negativeText, NEGATIVE_CASES, type NegativeResult } from "../eval/negative";
import { percent, scoreDraft, type Score } from "../eval/score";
import { EVAL_KINDS, EVAL_VISITS } from "../eval/visits";
import { catalog, codeSourceLines } from "../server/codes";
import { getModel } from "../server/model";
import type { CodePick, Draft, PlainLine } from "../server/model/types";
import type { FullNote } from "../server/notes";
import { plainSourceLines } from "../server/paperwork";
import { figuresNotIn, locate } from "../server/provenance";

const [limit, priceIn, priceOut] = process.argv.slice(2, 5).map(Number);
const name = process.argv[5] ?? "";
const most = Number(process.argv[6] ?? 0);
const onlyKind = process.argv[7] ?? "";
if (!(limit > 0) || !(priceIn > 0) || !(priceOut > 0) || !/^[a-z0-9-]+$/.test(name) || (onlyKind && !EVAL_KINDS.includes(onlyKind))) {
  console.error("Usage: npm run eval:capped -- <limit $> <input $ per million> <output $ per million> <run name> [most calls this run]");
  process.exit(1);
}
const RESULT = `eval/results/${name}.json`;
const MAX_OUTPUT = 16000; // what the provider code asks for on each request

type Saved = {
  id: string;
  ok: boolean;
  draft?: Draft;
  plain?: PlainLine[];
  picks?: CodePick[];
  failure?: string;
  inTokens: number;
  outTokens: number;
  ms: number;
};
const run: { model: string; priceIn: number; priceOut: number; spent: number; requests: number; saved: Saved[] } = existsSync(RESULT)
  ? JSON.parse(readFileSync(RESULT, "utf8"))
  : { model: "", priceIn, priceOut, spent: 0, requests: 0, saved: [] };

class LimitReached extends Error {}
let now = { inTokens: 0, outTokens: 0 };
let stopped = false;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const worst = (String(init?.body ?? "").length / 2) * (priceIn / 1e6) + MAX_OUTPUT * (priceOut / 1e6);
  if (run.spent + worst > limit) {
    stopped = true;
    throw new LimitReached("spending limit");
  }
  const res = await realFetch(input, init);
  const body = (await res.clone().json()) as { usage?: { input_tokens?: number; output_tokens?: number } };
  const i = body.usage?.input_tokens ?? 0,
    o = body.usage?.output_tokens ?? 0;
  run.requests++;
  run.spent += (i * priceIn + o * priceOut) / 1e6;
  now = { inTokens: now.inTokens + i, outTokens: now.outTokens + o };
  writeFileSync(RESULT, `${JSON.stringify(run, null, 1)}\n`);
  return res;
};

// Every negative case first, then one visit of each kind, then a second of each, and so on.
const visitsInTurn = [...EVAL_VISITS]
  .filter((v) => !onlyKind || v.kind === onlyKind)
  .sort((a, b) => Number(a.id.split("-").at(-1)) - Number(b.id.split("-").at(-1)));
const work = [...(onlyKind ? [] : NEGATIVE_CASES.map((c) => ({ id: `negative:${c.id}`, transcript: c.transcript }))), ...visitsInTurn];
const model = getModel();
if (!model.leavesServer || !model.name.startsWith("anthropic:")) {
  console.error("Set MODEL_PROVIDER=anthropic for this run.");
  process.exit(1);
}
run.model = model.name;
let calls = 0;
const of = (id: string): Saved | undefined => run.saved.find((s) => s.id === id);
/** Run one piece of work unless it is already saved, the limit stopped the run, or the call count is reached. */
async function step(id: string, ask: () => Promise<Partial<Saved>>): Promise<boolean> {
  if (of(id)?.ok) return true;
  if (stopped || (most && calls >= most)) return false;
  calls++;
  now = { inTokens: 0, outTokens: 0 };
  const started = Date.now();
  run.saved = run.saved.filter((s) => s.id !== id);
  try {
    run.saved.push({ id, ok: true, ...(await ask()), ...now, ms: Date.now() - started });
  } catch (e) {
    if (stopped) return false;
    // The kind of failure only: an error's words can repeat what it was sent.
    run.saved.push({ id, ok: false, failure: (e as Error).name, ...now, ms: Date.now() - started });
  }
  writeFileSync(RESULT, `${JSON.stringify(run, null, 1)}\n`);
  console.log(`${id}: ${of(id)!.ok ? "done" : "failed"}, spent so far $${run.spent.toFixed(4)}`);
  return true;
}
/** A drafted visit shaped as the app's note, so the rewrite and codes get exactly the lines the app would send. */
const asNote = (d: Draft): FullNote => ({ note: { format: "soap", format_def: null }, items: d.items }) as unknown as FullNote;

console.log(`Plan: ${work.length} drafts, then up to ${2 * EVAL_VISITS.length} rewrite and code requests. Limit $${limit}.`);
for (const w of work) if (!(await step(w.id, async () => ({ draft: await model.draft(w.transcript, "soap") })))) break;
for (const v of visitsInTurn) {
  const d = of(v.id);
  if (!d?.ok) continue;
  const plainLines = plainSourceLines(asNote(d.draft!));
  const codeLines = codeSourceLines(asNote(d.draft!)).map((l) => String(l.text));
  if (!(await step(`plain:${v.id}`, async () => ({ plain: await model.plain(plainLines) })))) break;
  if (!(await step(`codes:${v.id}`, async () => ({ picks: await model.codes(codeLines, catalog()) })))) break;
}
const total: Score = { lines: 0, untraced: 0, expected: 0, missed: 0, facts: 0, invented: 0, missedList: [], inventedList: [] };
let measured = 0,
  failed = 0;
for (const v of EVAL_VISITS) {
  const s = of(v.id);
  if (!s) continue;
  if (!s.ok) {
    failed++;
    continue;
  }
  measured++;
  const r = scoreDraft(v, s.draft!);
  for (const k of ["lines", "untraced", "expected", "missed", "facts", "invented"] as const) total[k] += r[k];
  total.missedList.push(...r.missedList.map((x) => `${v.id}: ${x}`));
  total.inventedList.push(...r.inventedList.map((x) => `${v.id}: ${x}`));
}
const negative: NegativeResult[] = NEGATIVE_CASES.flatMap((c) => {
  const s = of(`negative:${c.id}`);
  if (!s) return [];
  const why = s.ok ? c.grade(s.draft!) : "the model gave no usable draft";
  return [
    {
      id: c.id,
      check: c.check,
      mustNot: c.mustNot,
      outcome: !s.ok ? ("no draft" as const) : why ? ("failed" as const) : ("held" as const),
      why,
    },
  ];
});
// The rewrite: each sentence must quote words of the note lines it was given, and hold no figure those words lack.
let plainDone = 0,
  sentences = 0,
  unbacked = 0;
const unbackedList: string[] = [];
// The codes: as the app keeps them, a pick must be on the list and quote words of the assessment.
let codesDone = 0,
  picked = 0,
  dropped = 0;
const codesByKind: Record<string, Set<string>> = {};
const listed = new Set(catalog().map((c) => c.code));
// The dose change: one lisinopril entry with the current dose and the new dose typed.
let doseVisits = 0,
  doseTyped = 0;
for (const v of EVAL_VISITS) {
  const d = of(v.id);
  if (!d?.ok) continue;
  const p = of(`plain:${v.id}`);
  if (p?.ok) {
    plainDone++;
    const source = plainSourceLines(asNote(d.draft!)).join("\n");
    for (const l of p.plain!) {
      sentences++;
      if (!locate(l.quote, source) || figuresNotIn(l.text, l.quote).length) {
        unbacked++;
        unbackedList.push(`${v.id}: "${l.text}"`);
      }
    }
  }
  const c = of(`codes:${v.id}`);
  if (c?.ok) {
    codesDone++;
    const lines = codeSourceLines(asNote(d.draft!)).map((l) => String(l.text));
    for (const pick of c.picks!) {
      picked++;
      if (!listed.has(pick.code) || !lines.some((l) => locate(pick.quote, l))) dropped++;
      else (codesByKind[v.kind] ??= new Set()).add(pick.code);
    }
  }
  if (v.kind === "blood_pressure_follow_up") {
    doseVisits++;
    const meds = d.draft!.medications.filter((m) => m.name.toLowerCase().includes("lisinopril"));
    const to = v.expected.medications[0].doseValue!;
    if (meds.length === 1 && meds[0].newDoseValue === to && meds[0].doseValue === to / 2) doseTyped++;
  }
}
const ok = run.saved.filter((s) => s.ok).sort((a, b) => a.ms - b.ms);
const lines = [
  `Model: ${run.model}. Requests: ${run.requests}. Spent: $${run.spent.toFixed(4)} of a $${limit} limit.`,
  `Tokens: ${run.saved.reduce((n, s) => n + s.inTokens, 0)} in, ${run.saved.reduce((n, s) => n + s.outTokens, 0)} out.`,
  ok.length ? `Time per draft: median ${ok[ok.length >> 1].ms} ms, slowest ${ok.at(-1)!.ms} ms.` : "",
  `Visits measured: ${measured} of ${EVAL_VISITS.length} (of ${EVAL_KINDS.length} kinds), ${failed} failed.`,
  `Not found: ${percent(total.untraced, total.lines)} of ${total.lines}. Missed: ${percent(total.missed, total.expected)} of ${total.expected}. Made up: ${total.invented}.`,
  ...total.missedList.map((x) => `missed ${x}`),
  ...total.inventedList.map((x) => `made up ${x}`),
  ...judge(total, failed).map((v) => `${v.met ? "met" : "NOT MET"}: ${v.criterion} (${v.measured}, bar ${v.bar})`),
  `Plain-language rewrite: ${plainDone} visits, ${sentences} sentences, ${unbacked} not backed by the note (in the app each blocks approval).`,
  ...unbackedList.map((x) => `not backed ${x}`),
  `Code suggestions: ${codesDone} visits, ${picked} picks, ${dropped} dropped by the app's rules (not on the list, or words not in the assessment).`,
  ...Object.entries(codesByKind).map(([k, set]) => `codes kept for ${k}: ${[...set].sort().join(", ")}`),
  `Dose change typed as one entry with current and new dose: ${doseTyped} of ${doseVisits} visits.`,
  negativeText(negative),
];
const report = lines.filter(Boolean).join("\n");
console.log(report);
writeFileSync(
  `eval/results/${name}.md`,
  `# Evaluation run: ${name}\n\nMade-up visits only. Saved answers: \`${name}.json\`. No clinician has reviewed this output.\n\n${report}\n`,
);
