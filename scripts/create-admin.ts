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
import { blanksOf, defaultTemplateFiles, standardMap } from "../server/paperwork";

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
    const org = (await q("INSERT INTO orgs (name) VALUES ($1) RETURNING id", [orgName]))[0].id;
    const admin = (
      await q("INSERT INTO users (org_id, email, name, role, password_hash) VALUES ($1,$2,$3,'admin',$4) RETURNING id", [
        org,
        emailRaw.trim().toLowerCase(),
        name,
        hash,
      ])
    )[0].id;
    for (const t of defaultTemplateFiles()) {
      await q(
        "INSERT INTO form_templates (org_id, name, kind, file_bytes, blank_map, created_by) VALUES ($1,$2,$3,$4,($5::text)::jsonb,$6)",
        [org, t.name, t.kind, t.docx, JSON.stringify(standardMap(blanksOf(t.docx))), admin],
      );
    }
  });
  console.log(`Created "${orgName}" with admin ${emailRaw}. Sign in and add your clinicians under People.`);
} catch (e) {
  console.error(String((e as { code?: string }).code) === "23505" ? "That email address is already in use." : e);
  process.exitCode = 1;
}
await db.close();
