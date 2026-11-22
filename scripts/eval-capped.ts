/**
 * Measure the configured Anthropic model on the made-up evaluation with a hard spending limit:
 *   npm run eval:capped -- <limit in US dollars> <input $ per million> <output $ per million> [most calls this run]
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
import { getModel } from "../server/model";
import type { Draft } from "../server/model/types";

const [limit, priceIn, priceOut, most] = process.argv.slice(2).map(Number);
if (!(limit > 0) || !(priceIn > 0) || !(priceOut > 0)) {
  console.error("Usage: npm run eval:capped -- <limit $> <input $ per million> <output $ per million> [most calls this run]");
  process.exit(1);
}
const RESULT = "eval/results/capped-run.json";
const MAX_OUTPUT = 16000; // what the provider code asks for on each request

type Saved = { id: string; ok: boolean; draft?: Draft; failure?: string; inTokens: number; outTokens: number; ms: number };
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
const visitsInTurn = [...EVAL_VISITS].sort((a, b) => Number(a.id.split("-").at(-1)) - Number(b.id.split("-").at(-1)));
const work = [...NEGATIVE_CASES.map((c) => ({ id: `negative:${c.id}`, transcript: c.transcript })), ...visitsInTurn];
const model = getModel();
if (!model.leavesServer || !model.name.startsWith("anthropic:")) {
  console.error("Set MODEL_PROVIDER=anthropic for this run.");
  process.exit(1);
}
run.model = model.name;
let calls = 0;
for (const w of work) {
  if (run.saved.some((s) => s.id === w.id && s.ok)) continue;
  if (stopped || (most && calls >= most)) break;
  calls++;
  now = { inTokens: 0, outTokens: 0 };
  const started = Date.now();
  try {
    const draft = await model.draft(w.transcript, "soap");
    run.saved = run.saved.filter((s) => s.id !== w.id);
    run.saved.push({ id: w.id, ok: true, draft, ...now, ms: Date.now() - started });
  } catch (e) {
    if (stopped) break;
    // The kind of failure only: an error's words can repeat what it was sent.
    run.saved.push({ id: w.id, ok: false, failure: (e as Error).name, ...now, ms: Date.now() - started });
  }
  writeFileSync(RESULT, `${JSON.stringify(run, null, 1)}\n`);
  console.log(`${w.id}: ${run.saved.at(-1)!.ok ? "drafted" : "failed"}, spent so far $${run.spent.toFixed(4)}`);
}

const of = (id: string): Saved | undefined => run.saved.find((s) => s.id === id);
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
  negativeText(negative),
];
console.log(lines.filter(Boolean).join("\n"));
