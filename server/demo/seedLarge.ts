/**
 * A LARGER MADE-UP CLINIC for demos and load checks: 30 invented patients and 90 invented visits over
 * the past year, in one extra organisation. Names are built from two short lists and every family
 * name ends in "(demo)". The visits reuse the made-up demo conversations, so each has a recorded draft.
 * Nothing here is, or is based on, a real person.
 */
import type { Db } from "../db";
import { hashPassword } from "../auth";
import { blanksOf, defaultTemplateFiles, standardMap } from "../paperwork";
import { DEMO_PASSWORD } from "./seed";
import { DEMO_VISITS } from "./visits";

const GIVEN = ["Alder", "Briar", "Cedar", "Dale", "Ember", "Fern", "Glen", "Hazel", "Indigo", "Juniper"];
const FAMILY = ["Ashdown", "Birchfield", "Coldwater"];
export const LARGE_ORG = "Riverbend Medical Group (demo)";
export const LARGE_PATIENTS = GIVEN.length * FAMILY.length;
export const LARGE_VISITS_EACH = 3;

/** Adds the organisation once. Returns false when it is already there. */
export async function seedLarge(db: Db): Promise<boolean> {
  if ((await db.q("SELECT 1 FROM orgs WHERE name = $1", [LARGE_ORG])).length) return false;
  const hash = await hashPassword(DEMO_PASSWORD);
  const kinds = Object.values(DEMO_VISITS);
  await db.tx(async (q) => {
    const org = (
      await q("INSERT INTO orgs (name, address, phone) VALUES ($1, '300 Sample Road, Sampletown', '555-0300') RETURNING id", [LARGE_ORG])
    )[0].id;
    const clinicians: number[] = [];
    for (const [email, name, cred, role] of [
      ["clinician@riverbend.demo", "Dr. Quinn Marlow", "MD", "clinician"],
      ["clinician2@riverbend.demo", "Jesse Thorne", "NP", "clinician"],
      ["staff@riverbend.demo", "Rowan Pike", null, "staff"],
      ["admin@riverbend.demo", "Sage Holloway", null, "admin"],
    ] as const) {
      const id = (
        await q("INSERT INTO users (org_id, email, name, credentials, role, password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
          org,
          email,
          name,
          cred,
          role,
          hash,
        ])
      )[0].id;
      if (role === "clinician") clinicians.push(id);
    }
    for (const t of defaultTemplateFiles()) {
      await q("INSERT INTO form_templates (org_id, name, kind, file_bytes, blank_map) VALUES ($1,$2,$3,$4,($5::text)::jsonb)", [
        org,
        t.name,
        t.kind,
        t.docx,
        JSON.stringify(standardMap(blanksOf(t.docx))),
      ]);
    }
    let n = 0;
    for (const family of FAMILY)
      for (const given of GIVEN) {
        n++;
        const pid = (
          await q(
            `INSERT INTO patients (org_id, record_number, given_name, family_name, date_of_birth, sex, phone, insurer_name, member_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
            [
              org,
              `RB-${String(n).padStart(4, "0")}`,
              given,
              `${family} (demo)`,
              `${1950 + ((n * 7) % 50)}-${String(1 + (n % 12)).padStart(2, "0")}-${String(1 + ((n * 3) % 28)).padStart(2, "0")}`,
              ["female", "male", "other"][n % 3],
              `555-03${String(n).padStart(2, "0")}`,
              n % 2 ? "Example Health Plan" : "Sample Mutual",
              `RB-${100000 + n}`,
            ],
          )
        )[0].id;
        for (let v = 0; v < LARGE_VISITS_EACH; v++) {
          const visit = kinds[(n + v) % kinds.length];
          const clinician = clinicians[(n + v) % clinicians.length];
          await q(
            `INSERT INTO visits (org_id, patient_id, clinician_id, visit_date, visit_type, reason, transcript, transcript_source, created_by)
          VALUES ($1,$2,$3, current_date - ($4::int), $5, $6, $7, 'typed', $3)`,
            [org, pid, clinician, (n * 11 + v * 113) % 360, visit.visitType, visit.reason, visit.transcript],
          );
        }
      }
  });
  return true;
}
