/** Start: open the database, bring the schema up to date, load demo data if asked, listen. */
import { env, startupProblems } from "./env";
import { migrate, openPglite, openPostgres } from "./db";
import { loadSecret } from "./auth";
import { createApp, safeErrorLine } from "./app";
import { lockDemoSignIns, seedDemo } from "./demo/seed";
import { getModel } from "./model";
import { log } from "./log";
import { purgeRecordings } from "./recordings";
import { emptyOldUploads } from "./uploads";

async function main(): Promise<void> {
  const problems = startupProblems(env);
  if (problems.length) {
    for (const p of problems) log.error("settings.problem", p);
    log.error("start.refused", "Scribe did not start. Fix the settings above, or use DEMO_MODE=1 to look around with made-up data.");
    process.exit(1);
  }
  const db = env.databaseUrl ? await openPostgres(env.databaseUrl) : await openPglite(env.dataDir);
  const ran = await migrate(db);
  if (ran.length) log.info("db.migrated", `applied ${ran.join(", ")}`);
  await loadSecret(db);
  if (env.demoMode && (await seedDemo(db))) log.info("demo.loaded", "loaded made-up demo organisations, people, patients and visits");
  if (!env.demoMode) {
    const locked = await lockDemoSignIns(db);
    if (locked)
      log.info(
        "demo.locked",
        `DEMO MODE is off: locked ${locked} demo sign-in${locked === 1 ? "" : "s"} that still had the published demo password. Create real accounts with: npm run create-admin`,
      );
  }
  const model = getModel();
  log.info("model", `${model.name}. ${model.leavesServer ? "Transcripts are sent to this model service." : "Nothing leaves this server."}`);
  log.info("db", `${env.databaseUrl ? "PostgreSQL" : `in-process database at ${env.dataDir} (set DATABASE_URL for a real PostgreSQL)`}`);
  if (env.demoMode)
    log.info("demo.on", "DEMO MODE is on: demo sign-ins are shown on the sign-in page. Do not put real patient data in a demo server.");
  const server = createApp(db).listen(env.port, () => log.info("start", `Scribe is running at http://localhost:${env.port}`));
  // Recordings kept "for N days" are removed once they are older than that. Runs across organisations as the app's own login.
  const purge = (): void => {
    purgeRecordings(db)
      .then((n) => {
        if (n) log.info("recordings.removed", `removed ${n} past their keep time`);
      })
      .catch((e) => log.error("job.failed", safeErrorLine("JOB", "remove recordings past their keep time", e)));
  };
  const emptyOld = (): void => {
    emptyOldUploads(db).catch((e) => log.error("job.failed", safeErrorLine("JOB", "empty uploads nobody finished", e)));
  };
  purge();
  emptyOld();
  const purging = setInterval(() => {
    purge();
    emptyOld();
  }, 3600_000);
  purging.unref();
  const stop = (): void => {
    server.close(() => {
      db.close().finally(() => process.exit(0));
    });
    server.closeAllConnections();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  // Starting failed before any request: the error's own words are about settings, the schema or the database, not about a patient.
  log.error("start.failed", e instanceof Error ? e.message : "Scribe could not start.");
  process.exit(1);
});
