/** The audit trail: who viewed, signed, approved and exported what. Rows are added and read, never changed or removed. */
import type { Q } from "./db";

export const AUDIT_ACTIONS = [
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
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type Actor = { id: number; orgId: number; address?: string };

export async function audit(
  q: Q,
  actor: Actor,
  action: AuditAction,
  subject?: { kind: string; id: number },
  detail?: string,
): Promise<void> {
  await q(
    "INSERT INTO audit_events (org_id, user_id, action, subject_kind, subject_id, detail, address) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    [actor.orgId, actor.id, action, subject?.kind ?? null, subject?.id ?? null, detail ?? null, actor.address ?? null],
  );
}
