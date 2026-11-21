/**
 * SUGGESTED BILLING CODES. Suggestions only: each is shown with the words of the signed note it came
 * from, and a person accepts or rejects it. A suggestion is kept only if its code is in the code list
 * and its words really are in the note; anything else is dropped by code.
 */
import type { Q, Row } from "./db";
import { audit } from "./audit";
import { Refused } from "./approvals";
import { ICD10_STARTER } from "./codes/icd10Starter";
import { formatOf, NotFound } from "./kinds";
import { type FullNote, type User } from "./notes";
import { locate } from "./provenance";
import type { CatalogCode, CodePick } from "./model/types";

export const catalog = (): CatalogCode[] => ICD10_STARTER;

/** The lines codes may be suggested from: what the clinician recorded as the assessment. */
export function codeSourceLines(full: FullNote): Row[] {
  const sections = formatOf(full.note)
    .sections.filter((s) => s.part === "assessment")
    .map((s) => s.key);
  return full.items.filter((i) => sections.includes(i.section));
}

export async function storeSuggestions(q: Q, user: User, full: FullNote, picks: CodePick[]): Promise<{ kept: number; dropped: number }> {
  if (full.note.status !== "signed") throw new Refused("Codes are suggested from a signed note only.", 409);
  const lines = codeSourceLines(full);
  const byCode = new Map(catalog().map((c) => [c.code, c]));
  let kept = 0,
    dropped = 0;
  for (const p of picks) {
    const c = byCode.get(p.code);
    const line = lines.find((l) => locate(p.quote, l.text));
    if (!c || !line) {
      dropped++;
      continue;
    }
    const span = locate(p.quote, line.text)!;
    const done = await q(
      `INSERT INTO code_suggestions (org_id, note_id, code_system, code, description, note_item_id, source_words)
      VALUES ($1,$2,'ICD-10-CM',$3,$4,$5,$6) ON CONFLICT (note_id, code) DO NOTHING RETURNING id`,
      [user.orgId, full.note.id, c.code, c.description, line.id, line.text.slice(span.start, span.end)],
    );
    if (done.length) kept++;
  }
  await audit(q, user, "suggest_codes", { kind: "note", id: full.note.id }, `${kept} suggested, ${dropped} dropped by the check`);
  return { kept, dropped };
}

export const suggestionsOf = (q: Q, noteId: number): Promise<Row[]> =>
  q(
    `SELECT s.*, i.text AS line_text, u.name AS decided_by_name FROM code_suggestions s LEFT JOIN note_items i ON i.id = s.note_item_id
     LEFT JOIN users u ON u.id = s.decided_by WHERE s.note_id = $1 ORDER BY s.code`,
    [noteId],
  );

export async function decideCode(q: Q, user: User, id: number, state: "accepted" | "rejected"): Promise<number> {
  const s = (await q("SELECT * FROM code_suggestions WHERE id = $1", [id]))[0];
  if (!s) throw new NotFound("That suggestion was not found.");
  await q("UPDATE code_suggestions SET state = $1, decided_by = $2, decided_at = now() WHERE id = $3", [state, user.id, id]);
  await audit(q, user, "decide_code", { kind: "note", id: s.note_id }, `${s.code} ${state}`, [
    { field: "state", before: s.state, after: state },
  ]);
  return s.note_id;
}
