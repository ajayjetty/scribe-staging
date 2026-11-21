/**
 * Create an organisation and its first admin, for real use (no demo data).
 *
 *   ADMIN_PASSWORD='a long password' npm run create-admin -- "Organisation name" admin@example.org "Admin Name"
 *
 * The password is read from ADMIN_PASSWORD so it never appears in the command history.
 * The organisation also gets the three default letter templates.
 */
import { env } from "../server/env";
import { migrate, openPglite, openPostgres } from "../server/db";
import { hashPassword, MIN_PASSWORD } from "../server/auth";
import { createOrg, createPerson } from "../server/people";
import { addDefaultTemplates } from "../server/paperwork";

const [orgName, emailRaw, name] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD ?? "";
if (!orgName || !emailRaw || !name) {
  console.error('Usage: ADMIN_PASSWORD=... npm run create-admin -- "Organisation name" admin@example.org "Admin Name"');
  process.exit(1);
}
if (password.length < MIN_PASSWORD) {
  console.error(`Set ADMIN_PASSWORD to a password of at least ${MIN_PASSWORD} characters.`);
  process.exit(1);
}

const db = env.databaseUrl ? await openPostgres(env.databaseUrl) : await openPglite(env.dataDir);
await migrate(db);
const hash = await hashPassword(password);
try {
  await db.tx(async (q) => {
    const org = await createOrg(q, { name: orgName });
    const admin = await createPerson(q, { orgId: org, email: emailRaw, name, credentials: null, role: "admin", passwordHash: hash });
    await addDefaultTemplates(q, org, admin);
  });
  console.log(`Created "${orgName}" with admin ${emailRaw}. Sign in and add your clinicians under People.`);
} catch (e) {
  console.error(String((e as { code?: string }).code) === "23505" ? "That email address is already in use." : e);
  process.exitCode = 1;
}
await db.close();
