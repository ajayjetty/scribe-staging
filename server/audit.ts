/**
 * THE AUDIT TRAIL: who viewed, signed, approved and exported what, and for every change to a record, the
 * value before, the value after, who, when, and the request that asked for it. The role the app works as
 * can add and read these rows and can never change or remove them.
 */
import type { Q } from "./db";

const AUDIT_ACTIONS = [
  "sign_in",
  "sign_out",
  "view_patient",
  "view_visit",
  "view_document",
  "create_patient",
  "create_visit",
  "draft_note",
  "edit_note",
  "sign_note",
  "amend_note",
  "create_document",
  "edit_document",
  "approve_document",
  "export_document",
  "suggest_codes",
  "decide_code",
  "upload_template",
  "map_template",
  "add_user",
  "remove_user",
  "view_audit",
  "change_password",
  "set_model_limit",
  "play_recording",
  "change_settings",
  "add_format",
  "remove_format",
  "export_note",
  "print_note",
  "edit_patient",
  "edit_visit",
  "add_recipient",
  "remove_recipient",
  "second_approve_document",
  "create_meeting",
  "draft_meeting",
  "accept_meeting_item",
  "drop_meeting_item",
  "close_task",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Who is acting. `requestId` ties every row written while answering one request together; the same id is sent back in the response. */
export type Actor = { id: number; orgId: number; address?: string; requestId?: string };

/** One field of one record: what it held before and what it holds after. `null` means "nothing there". */
export type Change = { field: string; before: unknown; after: unknown };

const same = (a: unknown, b: unknown): boolean => (a == null && b == null) || JSON.stringify(plain(a)) === JSON.stringify(plain(b));
/** Values as they compare and as they are stored: a date as its text, a figure from the database as a number. */
const plain = (v: unknown): unknown =>
  v instanceof Date
    ? v.toISOString()
    : typeof v === "string" && v !== "" && !Number.isNaN(Number(v)) && String(Number(v)) === v
      ? Number(v)
      : (v ?? null);

/**
 * The fields that differ between a record before and after. Give `before` as null for something new, `after`
 * as null for something removed. Only the named fields are compared; a field equal on both sides is left out.
 */
export function changed(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  fields: readonly string[],
): Change[] {
  return fields
    .filter((f) => !same(before?.[f], after?.[f]))
    .map((f) => ({ field: f, before: plain(before?.[f]), after: plain(after?.[f]) }));
}

/** A row for something the app did by itself on a timer, with no person behind it. */
export async function auditByTheApp(q: Q, orgId: number, action: "purge_recordings", detail: string): Promise<void> {
  await q("INSERT INTO audit_events (org_id, action, detail) VALUES ($1, $2, $3)", [orgId, action, detail]);
}

export async function audit(
  q: Q,
  actor: Actor,
  action: AuditAction,
  subject?: { kind: string; id: number },
  detail?: string,
  changes?: Change[],
): Promise<void> {
  await q(
    "INSERT INTO audit_events (org_id, user_id, action, subject_kind, subject_id, detail, address, changes, request_id) VALUES ($1, $2, $3, $4, $5, $6, $7, ($8::text)::jsonb, $9)",
    [
      actor.orgId,
      actor.id,
      action,
      subject?.kind ?? null,
      subject?.id ?? null,
      detail ?? null,
      actor.address ?? null,
      changes?.length ? JSON.stringify(changes) : null,
      actor.requestId ?? null,
    ],
  );
}
