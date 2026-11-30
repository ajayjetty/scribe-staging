/**
 * ORGANISATIONS AND PEOPLE: the one place that writes the `orgs` and `users` tables.
 *
 * Every insert and update of those two tables is a function here, so there is one way to do each thing and
 * one file to read to know how an organisation or a sign-in can change. Callers check who may do it and
 * write the audit row; these functions only change the row. `scripts/check-one-write-path.mjs` fails the
 * build if another file writes either table.
 */
import type { Q } from "./db";

export type OrgInput = { name: string; address?: string | null; phone?: string | null };
export type PersonInput = {
  orgId: number;
  email: string;
  name: string;
  credentials: string | null;
  role: "admin" | "clinician" | "staff";
  passwordHash: string;
};

export async function createOrg(q: Q, org: OrgInput): Promise<number> {
  return (
    await q("INSERT INTO orgs (name, address, phone) VALUES ($1, $2, $3) RETURNING id", [org.name, org.address ?? null, org.phone ?? null])
  )[0].id;
}

export async function createPerson(q: Q, p: PersonInput): Promise<number> {
  return (
    await q("INSERT INTO users (org_id, email, name, credentials, role, password_hash) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
      p.orgId,
      p.email.trim().toLowerCase(),
      p.name.trim(),
      p.credentials?.trim() || null,
      p.role,
      p.passwordHash,
    ])
  )[0].id;
}

/** Marks a person as removed: they can no longer sign in, and every session they have ends. Their rows stay. True when it changed anything. */
export async function removePerson(q: Q, userId: number): Promise<boolean> {
  return (
    (
      await q("UPDATE users SET removed_at = now(), session_epoch = session_epoch + 1 WHERE id = $1 AND removed_at IS NULL RETURNING id", [
        userId,
      ])
    ).length > 0
  );
}

/** Sets a new password hash and ends every session the person has. Returns the number their new sessions must carry. */
export async function setPassword(q: Q, userId: number, passwordHash: string): Promise<number> {
  return (
    await q("UPDATE users SET password_hash = $1, session_epoch = session_epoch + 1 WHERE id = $2 RETURNING session_epoch", [
      passwordHash,
      userId,
    ])
  )[0].session_epoch;
}

export async function setDraftStyle(q: Q, userId: number, style: string, length: string): Promise<void> {
  await q("UPDATE users SET note_style = $1, note_length = $2 WHERE id = $3", [style, length, userId]);
}

// The organisation's own settings. Each changes the organisation the transaction is working for, and no other.
export async function setRecordingRule(q: Q, policy: string, days: number | null): Promise<void> {
  await q("UPDATE orgs SET recording_policy = $1, recording_keep_days = $2 WHERE id = current_org_id()", [policy, days]);
}
export async function setConsentReminder(q: Q, words: string): Promise<void> {
  await q("UPDATE orgs SET consent_reminder = $1 WHERE id = current_org_id()", [words]);
}
/** The document kinds that need a second clinician's yes before they can be downloaded. */
export async function setSecondApprovalKinds(q: Q, kinds: string[]): Promise<void> {
  await q("UPDATE orgs SET second_approval_kinds = array_remove(string_to_array($1, ','), '') WHERE id = current_org_id()", [
    kinds.join(","),
  ]);
}
export async function setVocabulary(q: Q, words: string): Promise<void> {
  await q("UPDATE orgs SET vocabulary = $1 WHERE id = current_org_id()", [words]);
}
export async function setModelCallLimit(q: Q, limit: number | null): Promise<void> {
  await q("UPDATE orgs SET monthly_model_call_limit = $1 WHERE id = current_org_id()", [limit]);
}
