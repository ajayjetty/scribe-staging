/** Adds the larger made-up clinic to the configured database:  npm run seed:large  */
import { env } from "../server/env";
import { migrate, openPglite, openPostgres } from "../server/db";
import { LARGE_ORG, LARGE_PATIENTS, LARGE_VISITS_EACH, seedLarge } from "../server/demo/seedLarge";

const db = env.databaseUrl ? await openPostgres(env.databaseUrl) : await openPglite(env.dataDir);
await migrate(db);
console.log(
  (await seedLarge(db))
    ? `Added "${LARGE_ORG}": ${LARGE_PATIENTS} made-up patients, ${LARGE_PATIENTS * LARGE_VISITS_EACH} made-up visits. Sign in as clinician@riverbend.demo with the demo password.`
    : `"${LARGE_ORG}" is already there. Nothing was added.`,
);
await db.close();
