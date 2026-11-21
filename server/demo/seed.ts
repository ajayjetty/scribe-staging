/**
 * MADE-UP DEMO DATA. Two invented organisations with invented people, patients and visits, so the
 * demo shows the whole flow and shows that one organisation cannot see the other. Nothing here is
 * real. The demo sign-ins share one published password and exist only when DEMO_MODE=1.
 */
import type { Db } from "../db";
import { hashPassword } from "../auth";
import { parseKind } from "../kinds";
import { createOrg, createPerson, removePerson } from "../people";
import { addDefaultTemplates } from "../paperwork";
import { createPatient, createVisit } from "../visits";
import { DEMO_VISITS } from "./visits";

export const DEMO_PASSWORD = "demo-scribe-only";

export const DEMO_ORGS = [
  {
    name: "Harbor Street Family Clinic (demo)",
    address: "100 Example Street, Sampletown",
    phone: "555-0100",
    users: [
      { email: "clinician@harbor.demo", name: "Dr. Robin Vale", credentials: "MD", role: "clinician" },
      { email: "staff@harbor.demo", name: "Sam Ortega", credentials: null, role: "staff" },
      { email: "admin@harbor.demo", name: "Pat Lindqvist", credentials: null, role: "admin" },
    ],
    patients: [
      {
        record: "HS-0001",
        given: "Jordan",
        family: "Avery (demo)",
        dob: "1984-03-12",
        sex: "female",
        phone: "555-0111",
        insurer: "Example Health Plan",
        member: "EX-000111",
        visit: "soreThroat",
      },
      {
        record: "HS-0002",
        given: "Casey",
        family: "Brook (demo)",
        dob: "1971-09-30",
        sex: "male",
        phone: "555-0112",
        insurer: "Example Health Plan",
        member: "EX-000112",
        visit: "kneePain",
      },
      {
        record: "HS-0003",
        given: "Morgan",
        family: "Delacroix (demo)",
        dob: "1962-01-05",
        sex: "female",
        phone: "555-0113",
        insurer: "Sample Mutual",
        member: "SM-000113",
        visit: "chronicFollowUp",
      },
    ],
  },
  {
    name: "Northgate Community Hospital, Outpatient (demo)",
    address: "200 Placeholder Avenue, Sampletown",
    phone: "555-0200",
    users: [
      { email: "clinician@northgate.demo", name: "Dr. Alex Imani", credentials: "DO", role: "clinician" },
      { email: "admin@northgate.demo", name: "Lee Fontaine", credentials: null, role: "admin" },
    ],
    patients: [
      {
        record: "NG-0001",
        given: "Riley",
        family: "Sutter (demo)",
        dob: "1995-07-21",
        sex: "male",
        phone: "555-0211",
        insurer: "Sample Mutual",
        member: "SM-000211",
        visit: "asthmaCheck",
      },
    ],
  },
] as const;

/** Loads the demo data once, on an empty database. Runs as the app's own login, before any request is served. */
export async function seedDemo(db: Db, visitDate: string = new Date().toISOString().slice(0, 10)): Promise<boolean> {
  if ((await db.q("SELECT 1 FROM orgs LIMIT 1")).length) return false;
  const hash = await hashPassword(DEMO_PASSWORD);
  await db.tx(async (q) => {
    for (const o of DEMO_ORGS) {
      const org = await createOrg(q, { name: o.name, address: o.address, phone: o.phone });
      const ids: Record<string, number> = {};
      for (const u of o.users) {
        ids[u.role] = await createPerson(q, {
          orgId: org,
          email: u.email,
          name: u.name,
          credentials: u.credentials,
          role: u.role,
          passwordHash: hash,
        });
      }
      await addDefaultTemplates(q, org, ids.admin);
      for (const p of o.patients) {
        // Demo rows go through the same contract check and the same write path as a row a person types.
        const pid = await createPatient(
          q,
          org,
          parseKind("patient", {
            recordNumber: p.record,
            givenName: p.given,
            familyName: p.family,
            dateOfBirth: p.dob,
            sex: p.sex,
            phone: p.phone,
            insurerName: p.insurer,
            memberId: p.member,
          }),
        );
        const v = DEMO_VISITS[p.visit];
        await createVisit(q, {
          orgId: org,
          cols: parseKind("visit", {
            patientId: pid,
            clinicianId: ids.clinician,
            visitDate: visitDate,
            visitType: v.visitType,
            reason: v.reason,
            transcript: v.transcript,
          }),
          source: "typed",
          clinicianLabel: "Clinician",
          createdBy: ids.clinician,
        });
      }
    }
  });
  return true;
}

/**
 * LEAVING DEMO MODE. The demo sign-ins share a password that is printed in this repository. When the server
 * starts with demo mode off, every account that still has that password is locked: it can no longer sign in.
 * What those accounts signed stays on record. Returns how many were locked.
 */
export async function lockDemoSignIns(db: Db): Promise<number> {
  const { default: bcrypt } = await import("bcryptjs");
  const rows = await db.q("SELECT id, password_hash FROM users WHERE removed_at IS NULL AND email LIKE '%.demo'");
  let locked = 0;
  for (const r of rows) {
    if (!(await bcrypt.compare(DEMO_PASSWORD, r.password_hash))) continue;
    if (await removePerson(db.q, r.id)) locked++;
  }
  return locked;
}
