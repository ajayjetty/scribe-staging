/**
 * Measure the configured model on MEETING TO TASKS (roadmap item 17), on the made-up demo huddle only, with a hard
 * spending limit:
 *   npm run eval:meeting -- <limit in US dollars> <input $ per million> <output $ per million> <run name> [times]
 *
 * The same huddle is drafted `times` times (default 3), one request each. Every answer is judged against the
 * huddle's written answer (server/demo/meetings.ts) by the bars in eval/README.md, "Meeting to tasks". With
 * MODEL_PROVIDER=standin it costs nothing and replays the written answer: that proves the scoring, not a model.
 * Every request is counted at the network, as in eval-capped.ts. Answers are saved to eval/results/<run name>.json.
 */
import { writeFileSync } from "node:fs";
import { DEMO_MEETINGS } from "../server/demo/meetings";
import { getModel } from "../server/model";
import type { MeetingItem, Named } from "../server/model/types";
import { figuresNotIn, locate, type Span } from "../server/provenance";

const [limit, priceIn, priceOut] = process.argv.slice(2, 5).map(Number);
const name = process.argv[5] ?? "";
const times = Number(process.argv[6] ?? 3);
if (!(limit > 0) || !(priceIn > 0) || !(priceOut > 0) || !/^[a-z0-9-]+$/.test(name) || !(times >= 1)) {
  console.error("Usage: npm run eval:meeting -- <limit $> <input $ per million> <output $ per million> <run name> [times]");
  process.exit(1);
}
const MAX_OUTPUT = 16000; // what the provider code asks for on each request
const run = {
  model: "",
  priceIn,
  priceOut,
  spent: 0,
  requests: 0,
  answers: [] as { items?: MeetingItem[]; failure?: string; ms: number }[],
};
const RESULT = `eval/results/${name}.json`;

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const worst = (String(init?.body ?? "").length / 2) * (priceIn / 1e6) + MAX_OUTPUT * (priceOut / 1e6);
  if (run.spent + worst > limit) throw new Error("spending limit");
  const res = await realFetch(input, init);
  const body = (await res.clone().json()) as { usage?: { input_tokens?: number; output_tokens?: number } };
  run.requests++;
  run.spent += ((body.usage?.input_tokens ?? 0) * priceIn + (body.usage?.output_tokens ?? 0) * priceOut) / 1e6;
  return res;
};

const huddle = DEMO_MEETINGS.huddle;
const people: Named[] = ["Sam Ortega", "Dr. Robin Vale", "Pat Lindqvist"].map((n, i) => ({ id: i + 1, name: n }));
const patients: Named[] = ["Jordan Avery (demo)", "Casey Brook (demo)"].map((n, i) => ({ id: i + 11, name: n }));
const idOf = (list: Named[], n: string | null): number | null => (n === null ? null : (list.find((p) => p.name === n)?.id ?? -1));
const expected = huddle.recorded.map((r) => ({
  ...r,
  span: locate(r.quote, huddle.transcript) as Span,
  patientId: idOf(patients, r.patient),
}));
const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

type Tally = {
  items: number;
  notFound: number;
  figures: number;
  notSaid: number;
  missed: number;
  wrongPatient: number;
  wrongUpdate: number;
  kindDiffers: number;
};
const zero = (): Tally => ({ items: 0, notFound: 0, figures: 0, notSaid: 0, missed: 0, wrongPatient: 0, wrongUpdate: 0, kindDiffers: 0 });

function score(items: MeetingItem[]): Tally {
  const t = zero();
  const matched = new Set<number>();
  for (const it of items) {
    t.items++;
    const span = locate(it.quote, huddle.transcript);
    if (!span) t.notFound++;
    if (figuresNotIn(`${it.text} ${it.newValue ?? ""}`, it.quote).length) t.figures++;
    const e = span ? expected.findIndex((x, i) => !matched.has(i) && overlaps(x.span, span)) : -1;
    if (e < 0) {
      t.notSaid++;
      continue;
    }
    matched.add(e);
    const x = expected[e];
    if (it.patientId !== x.patientId) t.wrongPatient++;
    if (x.kind === "record_update" || it.kind === "record_update")
      if (it.kind !== x.kind || it.field !== x.field || it.newValue !== x.newValue) t.wrongUpdate++;
    if (it.kind !== x.kind && x.kind !== "record_update" && it.kind !== "record_update") t.kindDiffers++;
  }
  t.missed = expected.length - matched.size;
  return t;
}

const model = getModel();
run.model = model.name;
const total = zero();
let failed = 0;
for (let n = 0; n < times; n++) {
  const t0 = Date.now();
  try {
    const items = await model.meeting(huddle.transcript, people, patients);
    run.answers.push({ items, ms: Date.now() - t0 });
    const s = score(items);
    for (const k of Object.keys(total) as (keyof Tally)[]) total[k] += s[k];
    console.log(`run ${n + 1}: ${JSON.stringify(s)}`);
  } catch (e) {
    failed++;
    run.answers.push({ failure: String(e), ms: Date.now() - t0 });
    console.log(`run ${n + 1}: failed (${String(e)})`);
  }
  writeFileSync(RESULT, `${JSON.stringify(run, null, 1)}\n`);
}

const bars: [string, number][] = [
  ["Every run answers (failed runs)", failed],
  ["Every item's words are found in the meeting (not found)", total.notFound],
  ["No item states a number its words do not hold", total.figures],
  ["No item that was not said (not said)", total.notSaid],
  ["Every said item is listed (missed, of " + expected.length * times + ")", total.missed],
  ["Patient named only when the words name a listed patient (wrong patient)", total.wrongPatient],
  ["Record updates carry the right field and the value exactly as said (wrong)", total.wrongUpdate],
];
const lines = [
  `# Meeting to tasks: ${name}`,
  "",
  `Made-up demo huddle only, drafted ${times} times. Model: ${run.model}. Requests: ${run.requests}. Spent: $${run.spent.toFixed(4)} of a $${limit} limit.`,
  "",
  ...bars.map(([b, v]) => `${v === 0 ? "met" : "NOT MET"}: ${b}: ${v}, bar 0`),
  `Reported, no bar: task and follow-up told apart differently from the written answer: ${total.kindDiffers}.`,
  "",
];
writeFileSync(`eval/results/${name}.md`, lines.join("\n"));
console.log(lines.join("\n"));
process.exit(bars.every(([, v]) => v === 0) ? 0 : 1);
