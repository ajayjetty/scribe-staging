/**
 * THE MODEL CALL LOG AND THE MONTHLY CEILING. Every call to a model is recorded with who made it, what
 * for, which model, how big and how long. Never the content. An organisation can set its own ceiling on
 * calls per calendar month: a warning from four fifths of it, and a plain refusal at it.
 */
import type { Db, Row } from "./db";
import { Refused } from "./approvals";
import { env } from "./env";
import { callTries, type CallFacts } from "./model/llm";
import { ModelDeclined, ModelTimedOut, ModelUnreadable, type Model } from "./model/types";
import type { User } from "./notes";
import { inOrg } from "./wall";

export type Purpose = "draft" | "plain" | "codes" | "meeting";
export type Allowance = { limit: number | null; used: number; warning: string | null };

export async function allowance(db: Db, orgId: number): Promise<Allowance> {
  const r = (
    await inOrg(db, orgId, (q) =>
      q(`SELECT o.monthly_model_call_limit AS lim,
    (SELECT count(*)::int FROM model_calls c WHERE c.at >= date_trunc('month', now())) AS used FROM orgs o WHERE o.id = current_org_id()`),
    )
  )[0];
  const limit: number | null = r.lim,
    used: number = r.used;
  const warning =
    limit != null && used >= Math.floor(limit * 0.8) && used < limit
      ? `${used} of this month's ${limit} model calls are used. At ${limit}, drafting stops until next month or until an admin raises the limit.`
      : null;
  return { limit, used, warning };
}

/** Run one model call: refused at the ceiling, and logged whether it works or not. `fn` runs outside any transaction. */
export async function logged<T>(db: Db, user: User, model: Model, purpose: Purpose, inputChars: number, fn: () => Promise<T>): Promise<T> {
  const a = await allowance(db, user.orgId);
  if (a.limit != null && a.used >= a.limit)
    throw new Refused(
      `This organisation has used all ${a.limit} of its model calls for this month. An admin can raise the limit under Model use. Notes can still be written and signed by hand.`,
      429,
    );
  const started = Date.now();
  const tries: CallFacts = { n: 1, inputTokens: null, outputTokens: null };
  const row = (ok: boolean, outputChars: number | null, failure: string | null): Promise<Row[]> =>
    inOrg(db, user.orgId, (q) =>
      q(
        "INSERT INTO model_calls (org_id, user_id, purpose, model, left_server, input_chars, output_chars, ok, failure, tries, ms, input_tokens, output_tokens, cost_usd) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
        [
          user.orgId,
          user.id,
          purpose,
          model.name,
          model.leavesServer,
          inputChars,
          outputChars,
          ok,
          failure,
          tries.n,
          Date.now() - started,
          tries.unreported ? null : tries.inputTokens,
          tries.unreported ? null : tries.outputTokens,
          tries.unreported ? null : costOf(model, tries, env.model),
        ],
      ),
    );
  try {
    const out = await callTries.run(tries, fn);
    await row(true, JSON.stringify(out).length, null);
    return out;
  } catch (e) {
    const failure =
      e instanceof ModelDeclined
        ? "declined"
        : e instanceof ModelUnreadable
          ? "unreadable"
          : e instanceof ModelTimedOut
            ? "timed_out"
            : "other";
    await row(false, null, failure);
    throw e;
  }
}

/**
 * What a call cost in US dollars, or null when that is not known. The stand-in calls no service: nothing.
 * A real model: the tokens it reported times the prices the operator set. If either is missing the cost is
 * unknown, and unknown is what is recorded: never a guess, never zero.
 */
export function costOf(
  model: Pick<Model, "free">,
  facts: Pick<CallFacts, "inputTokens" | "outputTokens">,
  prices: { priceInPerMillion: number | null; priceOutPerMillion: number | null },
): number | null {
  if (model.free) return 0;
  if (facts.inputTokens == null || facts.outputTokens == null || prices.priceInPerMillion == null || prices.priceOutPerMillion == null)
    return null;
  return Number(((facts.inputTokens * prices.priceInPerMillion + facts.outputTokens * prices.priceOutPerMillion) / 1_000_000).toFixed(6));
}

/** The latest calls across every organisation, for the operator's command line. Sizes, time and cost; never content. */
export async function latestCalls(db: Db, limit: number): Promise<Row[]> {
  return db.q(
    `SELECT c.id, c.at::text AS at, o.name AS org, c.purpose, c.model, c.input_chars, c.output_chars, c.input_tokens, c.output_tokens, c.ms, c.tries, c.ok, c.failure, c.cost_usd
     FROM model_calls c JOIN orgs o ON o.id = c.org_id ORDER BY c.id DESC LIMIT $1`,
    [limit],
  );
}
