/**
 * Print the latest model calls with their size, time and cost:  npm run calls  (or: npm run calls -- 50)
 * Reads the configured database as the operator. Shows sizes, time and cost; never the content of a call.
 */
import { env } from "../server/env";
import { migrate, openPglite, openPostgres } from "../server/db";
import { latestCalls } from "../server/modelCalls";

const limit = Math.max(1, Math.min(1000, Number(process.argv[2]) || 20));
const db = env.databaseUrl ? await openPostgres(env.databaseUrl) : await openPglite(env.dataDir);
await migrate(db);
const rows = await latestCalls(db, limit);
if (!rows.length) console.log("No model calls have been made yet.");
for (const c of rows) {
  const tokens = c.input_tokens == null ? "tokens not reported" : `${c.input_tokens} in, ${c.output_tokens} out tokens`;
  const cost = c.cost_usd == null ? "cost unknown" : `$${Number(c.cost_usd).toFixed(6)}`;
  console.log(
    `${String(c.at).slice(0, 19)}  ${c.org}  ${c.purpose}  ${c.model}  sent ${c.input_chars} characters, returned ${c.output_chars ?? "nothing"}  ${tokens}  ${c.ms} ms${c.tries > 1 ? `, ${c.tries} tries` : ""}  ${cost}  ${c.ok ? "worked" : c.failure}`,
  );
}
await db.close();
