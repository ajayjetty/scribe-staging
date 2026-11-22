/**
 * Measure the configured model on the evaluation set:  npm run eval
 * Uses the model in .env. The stand-in cannot be measured: it has no recordings for these visits and refuses them.
 * Sends only the made-up evaluation visits.
 * Prints a table and writes it to eval/results/<model>.md.
 */
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { getModel } from "../server/model";
import type { Model } from "../server/model/types";
import { judge, type Verdict } from "../eval/criteria";
import { negativeText, runNegative } from "../eval/negative";
import { percent, scoreDraft, type Score } from "../eval/score";
import { EVAL_KINDS, EVAL_VISITS } from "../eval/visits";

export async function runEval(model: Model): Promise<{ table: string; total: Score; failed: number }> {
  const by: Record<string, Score> = {};
  const zero = (): Score => ({ lines: 0, untraced: 0, expected: 0, missed: 0, facts: 0, invented: 0, missedList: [], inventedList: [] });
  const total = zero();
  let failed = 0;
  for (const v of EVAL_VISITS) {
    let s: Score;
    try {
      s = scoreDraft(v, await model.draft(v.transcript, "soap"));
    } catch {
      failed++;
      continue;
    }
    for (const into of [(by[v.kind] ??= zero()), total])
      for (const k of ["lines", "untraced", "expected", "missed", "facts", "invented"] as const) into[k] += s[k];
  }
  const row = (name: string, s: Score): string =>
    `| ${name} | ${s.lines} | ${percent(s.untraced, s.lines)} | ${s.expected} | ${percent(s.missed, s.expected)} | ${s.facts} | ${percent(s.invented, s.facts)} |`;
  const table = [
    "| Visit kind | Lines and facts drafted | Not found in the transcript | Facts expected | Missed | Vitals and medicines drafted | Made up |",
    "|---|---|---|---|---|---|---|",
    ...EVAL_KINDS.filter((k) => by[k]).map((k) => row(k.replace(/_/g, " "), by[k])),
    row("**all 40 visits**", total),
  ].join("\n");
  return { table, total, failed };
}

/** The run set against the bars in eval/criteria.ts, as a table for the result file. */
export function verdictText(verdicts: Verdict[]): string {
  return [
    "\n## Against the bars in eval/README.md\n",
    "| Criterion | Measured | Bar | Met |",
    "|---|---|---|---|",
    ...verdicts.map((v) => `| ${v.criterion} | ${v.measured} | ${v.bar} | ${v.met ? "yes" : "NO"} |`),
    "",
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const model = getModel();
  const { table, total, failed } = await runEval(model);
  if (failed === EVAL_VISITS.length) {
    console.log(`${model.name} drafted none of the ${failed} evaluation visits. Set a model in .env (MODEL_PROVIDER) to measure one.`);
    process.exit(1);
  }
  const verdicts = judge(total, failed);
  const negative = await runNegative((t) => model.draft(t, "soap"));
  const text = `# Evaluation: ${model.name}\n\nSet: 40 made-up visits, 5 of each of 8 kinds (\`eval/visits.ts\`), drafted as SOAP. Scoring: \`eval/score.ts\`.\n\n- **Not found in the transcript:** lines and facts whose source words are not in the transcript. In the app these are marked and block signing.\n- **Missed:** stated vitals, medicines, plan items and the assessment that the draft does not carry.\n- **Made up:** drafted vitals or medicines whose number or name is nowhere in the transcript.\n\n${table}\n\n${failed ? `${failed} visit${failed === 1 ? "" : "s"} could not be drafted and ${failed === 1 ? "is" : "are"} left out of the table.\n\n` : ""}These visits are scripted and simple. A good score here is a floor, not proof of quality on real conversations. No clinician has reviewed this output.\n`;
  writeFileSync(
    `eval/results/${model.name
      .replace(/[^A-Za-z0-9.-]+/g, "-")
      .replace(/-+$/, "")
      .toLowerCase()}.md`,
    text + verdictText(verdicts) + negativeText(negative),
  );
  console.log(text + verdictText(verdicts) + negativeText(negative));
  if (verdicts.some((v) => !v.met) || negative.some((n) => n.outcome !== "held")) process.exit(1);
}
