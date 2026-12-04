/**
 * WHAT NEEDS A PERSON'S YES.
 *
 * Only things that become final or leave the building. The list is closed on purpose: adding a
 * hold point, or removing one, is a decision somebody defends. A test fails if this list changes
 * without the test changing with it. (The pattern is the OpenJetty engine's: shared/approvals.ts.)
 *
 * Each yes is checked twice: here, by role and by "is the thing approved still current", and in the
 * database, by triggers that refuse the write (migrations/001_init.sql).
 */
import { createHash } from "node:crypto";

export type Role = "admin" | "clinician" | "staff";

export const APPROVALS = {
  /** A draft note becomes the signed note. */
  sign_note: { who: ["clinician"] as Role[], says: "I have read this note and it is accurate." },
  /** A filled document becomes final. */
  approve_document: { who: ["clinician"] as Role[], says: "I have read this document and approve it." },
  /** A second, different clinician confirms a document whose kind the organisation asks two yeses for. */
  second_approve_document: { who: ["clinician"] as Role[], says: "I am a second clinician. I have read this document and approve it." },
  /** A task, follow-up or patient record update drafted from a meeting is accepted. A record update changes the record only here. */
  accept_meeting_item: { who: ["clinician", "staff"] as Role[], says: "I have read this and it matches what was said." },
  /** An approved document is downloaded. Scribe itself sends nothing; the file leaves by a person's hand. */
  export_document: { who: ["clinician", "staff", "admin"] as Role[], says: "" },
  /** A signed note is downloaded as a file. Only the current signed version; never a draft. */
  export_note: { who: ["clinician", "staff"] as Role[], says: "" },
} as const;

export type Approval = keyof typeof APPROVALS;

export class Refused extends Error {
  status = 403;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export function mayApprove(action: Approval, role: Role): boolean {
  return (APPROVALS[action].who as Role[]).includes(role);
}

export function requireApproval(action: Approval, role: Role, saidYes: boolean): void {
  if (!mayApprove(action, role))
    throw new Refused(
      action === "export_document"
        ? "You may not export documents."
        : action === "export_note"
          ? "You may not export notes."
          : action === "accept_meeting_item"
            ? "Clinicians and staff accept what a meeting drafted."
            : "Only a clinician can do this.",
    );
  if (!saidYes) throw new Refused("Tick the box to confirm you have read it.", 400);
}

/** A stable fingerprint of what was approved, so a later check can tell whether it is still the same thing. */
export function fingerprint(parts: unknown): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
