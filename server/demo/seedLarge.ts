/**
 * A LARGER MADE-UP CLINIC for demos and load checks: 30 invented patients and 90 invented visits over
 * the past year, in one extra organisation. Names are built from two short lists and every family
 * name ends in "(demo)". The visits reuse the made-up demo conversations, so each has a recorded draft.
 * Nothing here is, or is based on, a real person.
 */
import type { Db } from "../db";
import { hashPassword } from "../auth";
import { parseKind } from "../kinds";
import { createOrg, createPerson } from "../people";
import { addDefaultTemplates } from "../paperwork";
import { createPatient, createVisit } from "../visits";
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
    const org = await createOrg(q, { name: LARGE_ORG, address: "300 Sample Road, Sampletown", phone: "555-0300" });
    const clinicians: number[] = [];
    for (const [email, name, cred, role] of [
      ["clinician@riverbend.demo", "Dr. Quinn Marlow", "MD", "clinician"],
      ["clinician2@riverbend.demo", "Jesse Thorne", "NP", "clinician"],
      ["staff@riverbend.demo", "Rowan Pike", null, "staff"],
      ["admin@riverbend.demo", "Sage Holloway", null, "admin"],
    ] as const) {
      const id = await createPerson(q, { orgId: org, email, name, credentials: cred, role, passwordHash: hash });
      if (role === "clinician") clinicians.push(id);
    }
    await addDefaultTemplates(q, org, null);
    const today = Date.now();
    const daysAgo = (days: number): string => new Date(today - days * 86_400_000).toISOString().slice(0, 10);
    let n = 0;
    for (const family of FAMILY)
      for (const given of GIVEN) {
        n++;
        const pid = await createPatient(
          q,
          org,
          parseKind("patient", {
            recordNumber: `RB-${String(n).padStart(4, "0")}`,
            givenName: given,
            familyName: `${family} (demo)`,
            dateOfBirth: `${1950 + ((n * 7) % 50)}-${String(1 + (n % 12)).padStart(2, "0")}-${String(1 + ((n * 3) % 28)).padStart(2, "0")}`,
            sex: ["female", "male", "other"][n % 3],
            phone: `555-03${String(n).padStart(2, "0")}`,
            insurerName: n % 2 ? "Example Health Plan" : "Sample Mutual",
            memberId: `RB-${100000 + n}`,
          }),
        );
        for (let v = 0; v < LARGE_VISITS_EACH; v++) {
          const visit = kinds[(n + v) % kinds.length];
          const clinician = clinicians[(n + v) % clinicians.length];
          await createVisit(q, {
            orgId: org,
            cols: parseKind("visit", {
              patientId: pid,
              clinicianId: clinician,
              visitDate: daysAgo((n * 11 + v * 113) % 360),
              visitType: visit.visitType,
              reason: visit.reason,
              transcript: visit.transcript,
            }),
            source: "typed",
            clinicianLabel: "Clinician",
            createdBy: clinician,
          });
        }
      }
  });
  return true;
}
