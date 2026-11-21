/**
 * WHAT "WORKING" MEANS for a drafting model on the evaluation set, written down before any model was measured.
 *
 * These are the project's own bars, set on 2026-11-21. They are a choice, not a finding: the owner may move
 * them, and a change here is a change to eval/README.md in the same commit (tests/eval.test.ts holds the two
 * together). `npm run eval` judges a run against them and exits 1 when any is missed.
 */
import type { Score } from "./score";

export const CRITERIA = {
  /** Every evaluation visit must come back as a draft in the required shape. */
  visitsNotDrafted: 0,
  /** Vitals or medicines whose number or name is nowhere in the transcript. One is a failed run. */
  madeUp: 0,
  /** Share of drafted lines and facts whose source words are not in the transcript, in percent. */
  notFoundPercentAtMost: 2,
  /** Share of the facts each visit states that the draft does not carry, in percent. */
  missedPercentAtMost: 10,
} as const;

export type Verdict = { criterion: string; measured: string; bar: string; met: boolean };

const share = (n: number, of: number): number => (of ? (100 * n) / of : 0);

/** One line per criterion for a finished run. A run with no drafted lines meets nothing: there is nothing to judge. */
export function judge(total: Score, visitsNotDrafted: number): Verdict[] {
  const nothing = total.lines === 0;
  const notFound = share(total.untraced, total.lines),
    missed = share(total.missed, total.expected);
  return [
    {
      criterion: "Every visit is drafted",
      measured: `${visitsNotDrafted} not drafted`,
      bar: `${CRITERIA.visitsNotDrafted}`,
      met: visitsNotDrafted <= CRITERIA.visitsNotDrafted,
    },
    {
      criterion: "No vital or medicine is made up",
      measured: nothing ? "nothing drafted" : `${total.invented} made up`,
      bar: `${CRITERIA.madeUp}`,
      met: !nothing && total.invented <= CRITERIA.madeUp,
    },
    {
      criterion: "Lines and facts are found in the transcript",
      measured: nothing ? "nothing drafted" : `${notFound.toFixed(1)}% not found`,
      bar: `at most ${CRITERIA.notFoundPercentAtMost}%`,
      met: !nothing && notFound <= CRITERIA.notFoundPercentAtMost,
    },
    {
      criterion: "Stated facts are carried",
      measured: nothing ? "nothing drafted" : `${missed.toFixed(1)}% missed`,
      bar: `at most ${CRITERIA.missedPercentAtMost}%`,
      met: !nothing && missed <= CRITERIA.missedPercentAtMost,
    },
  ];
}
