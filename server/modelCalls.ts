/**
 * THE MODEL CALL LOG AND THE MONTHLY CEILING. Every call to a model is recorded with who made it, what
 * for, which model, how big and how long. Never the content. An organisation can set its own ceiling on
 * calls per calendar month: a warning from four fifths of it, and a plain refusal at it.
 */
import type { Db, Row } from "./db";
import { Refused } from "./approvals";
import { callTries } from "./model/llm";
import { ModelDeclined, ModelUnreadable, type Model } from "./model/types";
import type { User } from "./notes";
import { inOrg } from "./wall";

export type Purpose = "draft" | "plain" | "codes";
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
  const tries = { n: 1 };
  const row = (ok: boolean, outputChars: number | null, failure: string | null): Promise<Row[]> =>
    inOrg(db, user.orgId, (q) =>
      q(
        "INSERT INTO model_calls (org_id, user_id, purpose, model, left_server, input_chars, output_chars, ok, failure, tries, ms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [user.orgId, user.id, purpose, model.name, model.leavesServer, inputChars, outputChars, ok, failure, tries.n, Date.now() - started],
      ),
    );
  try {
    const out = await callTries.run(tries, fn);
    await row(true, JSON.stringify(out).length, null);
    return out;
  } catch (e) {
    await row(false, null, e instanceof ModelDeclined ? "declined" : e instanceof ModelUnreadable ? "unreadable" : "other");
    throw e;
  }
}
