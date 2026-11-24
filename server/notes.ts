/**
 * THE NOTE: drafted by the model, checked by code, edited and signed by the clinician.
 * Every function here runs inside the wall (the `q` it is given is already scoped to one organisation).
 */
import type { Q, Row } from "./db";
import { audit, changed, type Actor } from "./audit";
import { fingerprint, Refused, requireApproval, type Role } from "./approvals";
import {
  FORMATS,
  formatOf,
  insertSql,
  KINDS,
  NotFound,
  NotValid,
  parseKind,
  sectionOf,
  type FormatDef,
  type Field,
  type KindName,
  type NoteFormat,
  type Source,
} from "./kinds";
import { figuresNotIn, locate } from "./provenance";
import { getVisit } from "./visits";
import { makeDocx, type Para } from "./docxBuild";
import type { Draft } from "./model/types";

export type User = Actor & {
  name: string;
  role: Role;
  email: string;
  credentials: string | null;
  style?: { style: "bullets" | "prose"; length: "brief" | "standard" | "detailed" };
};

export const FACT_KINDS = ["medication", "vital", "problem", "planItem"] as const satisfies readonly KindName[];
export type FactKind = (typeof FACT_KINDS)[number];

const one = async (q: Q, text: string, params: unknown[]): Promise<Row | undefined> => (await q(text, params))[0];

/** Where a model's quoted words stand in the transcript: a transcript source with its place, or untraced. */
function sourceOf(
  quote: string | null | undefined,
  transcript: string,
  claim: string,
): { source: Source; source_start: number | null; source_end: number | null; words: string | null } {
  const span = locate(quote, transcript);
  // Real words are not enough: a line that states a figure its own source words do not hold is not traced either.
  if (!span || figuresNotIn(claim, transcript.slice(span.start, span.end)).length)
    return { source: "untraced", source_start: null, source_end: null, words: (quote ?? "").trim() || null };
  return { source: "transcript", source_start: span.start, source_end: span.end, words: transcript.slice(span.start, span.end) };
}

/**
 * Keep a model's draft as the visit's draft note. Any earlier unsigned draft of the visit is thrown away.
 * Returns the note id and how many typed facts were left out because they did not fit their contract.
 */
export async function storeDraft(
  q: Q,
  actor: Actor,
  visit: Row,
  format: NoteFormat | `custom:${number}`,
  draft: Draft,
  modelName: string,
  custom?: FormatDef,
): Promise<{ noteId: number; leftOut: number; untraced: number; misfiled: number }> {
  const def = custom ?? FORMATS[format as NoteFormat];
  if (!def) throw new NotValid("Pick a note format.");
  // Drafting again never deletes anything. The visit's open draft is kept as the same note; the lines and facts
  // it had are marked as removed (who, when), and the new ones are added beside them.
  const open = await one(q, "SELECT id FROM notes WHERE visit_id = $1 AND status = 'draft'", [visit.id]);
  let note: Row;
  if (open) {
    for (const table of ["note_items", ...FACT_KINDS.map((k) => KINDS[k].table)]) {
      await q(`UPDATE ${table} SET removed_at = now(), removed_by = $1 WHERE note_id = $2 AND removed_at IS NULL`, [actor.id, open.id]);
    }
    await q("UPDATE notes SET format = $1, format_def = ($2::text)::jsonb, drafted_by = $3 WHERE id = $4", [
      format,
      custom ? JSON.stringify(custom) : null,
      modelName,
      open.id,
    ]);
    note = open;
  } else {
    const last = await one(q, "SELECT coalesce(max(version), 0) AS v FROM notes WHERE visit_id = $1", [visit.id]);
    note = (
      await q(
        "INSERT INTO notes (org_id, visit_id, format, format_def, version, drafted_by) VALUES ($1, $2, $3, ($4::text)::jsonb, $5, $6) RETURNING id",
        [actor.orgId, visit.id, format, custom ? JSON.stringify(custom) : null, Number(last!.v) + 1, modelName],
      )
    )[0];
  }
  const transcript: string = visit.transcript;
  const fallback = def.sections[0].key;
  let untraced = 0,
    leftOut = 0,
    misfiled = 0,
    position = 0;
  const snapshot: Array<{ section: string; text: string }> = [];
  for (const item of draft.items) {
    const text = (item.text ?? "").trim();
    if (!text) continue;
    const s = sourceOf(item.quote, transcript, text);
    if (s.source === "untraced") untraced++;
    // A line whose section this format does not have is kept (losing it would be worse) under the first
    // section, counted, and reported to the clinician with the draft. It is never filed there silently.
    const known = !!sectionOf(def, item.section);
    if (!known) misfiled++;
    const section = known ? item.section : fallback;
    await q(
      `INSERT INTO note_items (org_id, note_id, section, position, text, source, source_start, source_end, source_words, drafted_text) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$5)`,
      [actor.orgId, note.id, section, position++, text, s.source, s.source_start, s.source_end, s.words],
    );
    snapshot.push({ section, text });
  }
  await q("UPDATE notes SET draft_snapshot = ($1::text)::jsonb WHERE id = $2", [JSON.stringify(snapshot), note.id]);
  const facts: Array<[FactKind, Array<Record<string, unknown> & { quote: string }>]> = [
    ["medication", draft.medications],
    ["vital", draft.vitals],
    ["problem", draft.problems],
    ["planItem", draft.planItems],
  ];
  const unclear = unclearDoses(draft.medications.map((m) => ({ name: m.name, dose_value: m.doseValue })));
  for (const [kind, rows] of facts) {
    for (const row of rows) {
      let cols: Record<string, unknown>;
      try {
        cols = parseKind(kind, row);
      } catch {
        leftOut++;
        continue;
      }
      const claim = Object.entries(cols)
        .filter(([c, v]) => v != null && !c.startsWith("new_dose"))
        .map(([, v]) => v)
        .join(" ");
      let s = sourceOf(row.quote, transcript, claim);
      const newDose: Record<string, unknown> = {};
      if (kind === "medication" && cols.new_dose_value != null) {
        // The new dose has its own source words, and must be found in them just as the current dose must.
        const n = sourceOf(row.newDoseQuote as string | null, transcript, String(cols.new_dose_value));
        Object.assign(newDose, { new_as_said: n.words, new_source_start: n.source_start, new_source_end: n.source_end });
        if (n.source === "untraced") s = { ...s, source: "untraced", source_start: null, source_end: null };
      }
      if (kind === "medication" && unclear.has(doseKey(cols.name))) s = { ...s, source: "untraced", source_start: null, source_end: null };
      if (s.source === "untraced") untraced++;
      const ins = insertSql(KINDS[kind].table, {
        org_id: actor.orgId,
        note_id: note.id,
        ...cols,
        ...newDose,
        as_said: s.words,
        source: s.source,
        source_start: s.source_start,
        source_end: s.source_end,
      });
      await q(ins.text, ins.params);
    }
  }
  await audit(
    q,
    actor,
    "draft_note",
    { kind: "note", id: note.id },
    `format ${format}, drafted by ${modelName}${misfiled ? `, ${misfiled} line(s) named a section this format does not have` : ""}${leftOut ? `, ${leftOut} typed fact(s) did not fit and were left out` : ""}`,
  );
  return { noteId: note.id, leftOut, untraced, misfiled };
}

export type FullNote = {
  note: Row;
  items: Row[];
  facts: Record<FactKind, Row[]>;
  untraced: number;
  /** False when a signed note no longer matches the fingerprint taken at signing: something changed it behind the app's back. */
  intact: boolean;
};

export async function getNote(q: Q, noteId: number): Promise<FullNote> {
  const note = await one(
    q,
    `SELECT n.*, n.signed_at::text AS signed_at, u.name AS signed_by_name, u.credentials AS signed_by_credentials
    FROM notes n LEFT JOIN users u ON u.id = n.signed_by WHERE n.id = $1`,
    [noteId],
  );
  if (!note) throw new NotFound("That note was not found.");
  const items = await q(
    `SELECT i.*, i.edited_at::text AS edited_at, u.name AS edited_by_name FROM note_items i LEFT JOIN users u ON u.id = i.edited_by
    WHERE i.note_id = $1 AND i.removed_at IS NULL ORDER BY i.position, i.id`,
    [noteId],
  );
  const facts = {} as Record<FactKind, Row[]>;
  let untraced = items.filter((i) => i.source === "untraced").length;
  for (const kind of FACT_KINDS) {
    facts[kind] = await q(`SELECT * FROM ${KINDS[kind].table} WHERE note_id = $1 AND removed_at IS NULL ORDER BY id`, [noteId]);
    untraced += facts[kind].filter((f) => f.source === "untraced").length;
  }
  const full: FullNote = { note, items, facts, untraced, intact: true };
  full.intact = note.status === "draft" || noteFingerprint(full) === note.signed_hash;
  return full;
}

/** The newest version of a visit's note, and every version for the history list. */
export async function notesOfVisit(q: Q, visitId: number): Promise<Row[]> {
  return q("SELECT id, version, status, format, signed_at::text AS signed_at FROM notes WHERE visit_id = $1 ORDER BY version DESC", [
    visitId,
  ]);
}

async function draftNote(q: Q, noteId: number): Promise<Row> {
  const note = await one(q, "SELECT * FROM notes WHERE id = $1", [noteId]);
  if (!note) throw new NotFound("That note was not found.");
  if (note.status !== "draft") throw new Refused("A signed note cannot be changed. Make a correction as a new version.", 409);
  return note;
}

const mayEdit = (user: User): void => {
  if (user.role !== "clinician") throw new Refused("Only a clinician can change a note.");
};

export async function editItem(q: Q, user: User, itemId: number, text: string): Promise<number> {
  mayEdit(user);
  const item = await one(q, "SELECT * FROM note_items WHERE id = $1", [itemId]);
  if (!item) throw new NotFound("That line was not found.");
  await draftNote(q, item.note_id);
  const t = text.trim();
  if (!t) throw new NotValid("A line cannot be empty. Remove it instead.");
  if (t !== item.text) {
    await q(
      "UPDATE note_items SET text = $1, source = 'clinician', source_start = NULL, source_end = NULL, edited_by = $2, edited_at = now() WHERE id = $3",
      [t, user.id, itemId],
    );
    await audit(
      q,
      user,
      "edit_note",
      { kind: "note", id: item.note_id },
      `line ${itemId} edited`,
      changed(item, { text: t, source: "clinician" }, ["text", "source"]),
    );
  }
  return item.note_id;
}

export async function addItem(q: Q, user: User, noteId: number, section: string, text: string): Promise<void> {
  mayEdit(user);
  const note = await draftNote(q, noteId);
  if (!sectionOf(formatOf(note), section)) throw new NotValid("That section is not part of this note format.");
  const t = text.trim();
  if (!t) throw new NotValid("Type the line to add.");
  const pos = await one(q, "SELECT coalesce(max(position), -1) + 1 AS p FROM note_items WHERE note_id = $1", [noteId]);
  const added = await q(
    "INSERT INTO note_items (org_id, note_id, section, position, text, source, edited_by, edited_at) VALUES ($1,$2,$3,$4,$5,'clinician',$6, now()) RETURNING id",
    [user.orgId, noteId, section, pos!.p, t, user.id],
  );
  await audit(
    q,
    user,
    "edit_note",
    { kind: "note", id: noteId },
    `line ${added[0].id} added`,
    changed(null, { section, text: t, source: "clinician" }, ["section", "text", "source"]),
  );
}

export async function removeItem(q: Q, user: User, itemId: number): Promise<number> {
  mayEdit(user);
  const item = await one(q, "SELECT note_id, text, removed_at FROM note_items WHERE id = $1", [itemId]);
  if (!item) throw new NotFound("That line was not found.");
  await draftNote(q, item.note_id);
  await q("UPDATE note_items SET removed_at = now(), removed_by = $1 WHERE id = $2 AND removed_at IS NULL", [user.id, itemId]);
  await audit(q, user, "edit_note", { kind: "note", id: item.note_id }, `line ${itemId} removed (kept, marked)`, [
    { field: "removed", before: false, after: true },
    { field: "text", before: item.text, after: item.text },
  ]);
  return item.note_id;
}

export async function addFact(q: Q, user: User, noteId: number, kind: FactKind, input: Record<string, unknown>): Promise<void> {
  mayEdit(user);
  await draftNote(q, noteId);
  const added = parseKind(kind, input);
  const ins = insertSql(KINDS[kind].table, { org_id: user.orgId, note_id: noteId, ...added, source: "clinician" });
  await q(ins.text, ins.params);
  await audit(
    q,
    user,
    "edit_note",
    { kind: "note", id: noteId },
    `${KINDS[kind].label.toLowerCase()} added`,
    changed(null, added, Object.keys(added)),
  );
}

/** Change a typed fact in place. From then on it is the clinician's own entry; the words first said stay beside it. */
export async function editFact(q: Q, user: User, kind: FactKind, id: number, input: Record<string, unknown>): Promise<number> {
  mayEdit(user);
  const row = await one(q, `SELECT * FROM ${KINDS[kind].table} WHERE id = $1`, [id]);
  if (!row) throw new NotFound("That entry was not found.");
  await draftNote(q, row.note_id);
  const cols = parseKind(kind, input);
  const names = Object.keys(cols);
  await q(
    `UPDATE ${KINDS[kind].table} SET ${names.map((n, i) => `${n} = $${i + 1}`).join(", ")}, source = 'clinician', source_start = NULL, source_end = NULL WHERE id = $${names.length + 1}`,
    [...names.map((n) => cols[n]), id],
  );
  await audit(
    q,
    user,
    "edit_note",
    { kind: "note", id: row.note_id },
    `${KINDS[kind].label.toLowerCase()} ${id} edited`,
    changed(row, { ...cols, source: "clinician" }, [...names, "source"]),
  );
  return row.note_id;
}

export async function removeFact(q: Q, user: User, kind: FactKind, id: number): Promise<number> {
  mayEdit(user);
  const row = await one(q, `SELECT * FROM ${KINDS[kind].table} WHERE id = $1`, [id]);
  if (!row) throw new NotFound("That entry was not found.");
  await draftNote(q, row.note_id);
  await q(`UPDATE ${KINDS[kind].table} SET removed_at = now(), removed_by = $1 WHERE id = $2 AND removed_at IS NULL`, [user.id, id]);
  await audit(q, user, "edit_note", { kind: "note", id: row.note_id }, `${KINDS[kind].label.toLowerCase()} ${id} removed (kept, marked)`, [
    { field: "removed", before: false, after: true },
  ]);
  return row.note_id;
}

/**
 * Draft one section again and leave everything else alone: the other sections keep their lines, their ids and
 * the clinician's edits. The section's own lines are replaced by the new ones, each checked against the transcript.
 */
export async function replaceSection(
  q: Q,
  user: User,
  noteId: number,
  section: string,
  draft: Draft,
): Promise<{ lines: number; untraced: number }> {
  mayEdit(user);
  const note = await draftNote(q, noteId);
  if (!sectionOf(formatOf(note), section)) throw new NotValid("That section is not part of this note format.");
  const visit = await getVisit(q, note.visit_id);
  await q("UPDATE note_items SET removed_at = now(), removed_by = $1 WHERE note_id = $2 AND section = $3 AND removed_at IS NULL", [
    user.id,
    noteId,
    section,
  ]);
  let position = Number((await one(q, "SELECT coalesce(max(position), -1) + 1 AS p FROM note_items WHERE note_id = $1", [noteId]))!.p),
    lines = 0,
    untraced = 0;
  for (const item of draft.items) {
    const text = (item.text ?? "").trim();
    if (item.section !== section || !text) continue;
    const s = sourceOf(item.quote, visit.transcript, text);
    if (s.source === "untraced") untraced++;
    await q(
      `INSERT INTO note_items (org_id, note_id, section, position, text, source, source_start, source_end, source_words, drafted_text) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$5)`,
      [user.orgId, noteId, section, position++, text, s.source, s.source_start, s.source_end, s.words],
    );
    lines++;
  }
  await audit(q, user, "edit_note", { kind: "note", id: noteId }, `section ${section} drafted again`);
  return { lines, untraced };
}

export type Change = {
  section: string;
  kind: "kept" | "edited" | "removed" | "added";
  before: string | null;
  after: string | null;
  by?: string | null;
};

/** What changed between the draft as first written and the note as it stands: line by line, for the clinician and for review. */
export function changesOf(full: FullNote): Change[] {
  const snapshot: Array<{ section: string; text: string }> = full.note.draft_snapshot ?? [];
  const out: Change[] = [];
  const stillThere = new Map<string, number>();
  for (const i of full.items)
    if (i.drafted_text != null)
      stillThere.set(`${i.section}\n${i.drafted_text}`, (stillThere.get(`${i.section}\n${i.drafted_text}`) ?? 0) + 1);
  for (const s of snapshot) {
    const key = `${s.section}\n${s.text}`;
    const n = stillThere.get(key) ?? 0;
    if (n > 0) stillThere.set(key, n - 1);
    else out.push({ section: s.section, kind: "removed", before: s.text, after: null });
  }
  for (const i of full.items) {
    if (i.drafted_text == null) out.push({ section: i.section, kind: "added", before: null, after: i.text, by: i.edited_by_name });
    else if (i.drafted_text !== i.text)
      out.push({ section: i.section, kind: "edited", before: i.drafted_text, after: i.text, by: i.edited_by_name });
    else out.push({ section: i.section, kind: "kept", before: i.text, after: i.text });
  }
  return out;
}

export const NOT_INTACT =
  "This signed note no longer matches what was signed. Nothing can be made from it or exported until someone looks into it.";
/** Refuse to use a signed note whose content no longer matches its signature. */
export function requireIntact(full: FullNote): void {
  if (!full.intact) throw new Refused(NOT_INTACT, 409);
}

/** What a signature covers: every line and every typed fact, in order. */
function noteFingerprint(full: FullNote): string {
  return fingerprint({
    format: full.note.format,
    version: full.note.version,
    items: full.items.map((i) => [i.section, i.text, i.source]),
    facts: FACT_KINDS.map((k) =>
      full.facts[k].map((f) =>
        (Object.values(KINDS[k].fields) as Field[])
          .filter((fld) => !fld.addedLater || f[fld.column] != null)
          .map((fld) => String(f[fld.column] ?? "")),
      ),
    ),
  });
}

/**
 * THE CLINICIAN'S YES. Refused unless a clinician ticked the box, the note is a draft, it has lines,
 * and no line is still marked "not found in the transcript". The database refuses the same things again.
 * Signing a correction replaces the earlier signed version and marks its documents out of date.
 */
export async function signNote(q: Q, user: User, noteId: number, saidYes: boolean): Promise<void> {
  requireApproval("sign_note", user.role, saidYes);
  const full = await getNote(q, noteId);
  if (full.note.status !== "draft") throw new Refused("This note is already signed.", 409);
  if (!full.items.length) throw new Refused("An empty note cannot be signed.", 409);
  if (full.untraced > 0)
    throw new Refused(
      `${full.untraced} line${full.untraced === 1 ? " was" : "s were"} not found in the transcript. Edit or remove ${full.untraced === 1 ? "it" : "them"} before signing.`,
      409,
    );
  const earlier = await q("SELECT id FROM notes WHERE visit_id = $1 AND status = 'signed'", [full.note.visit_id]);
  for (const e of earlier) {
    await q("UPDATE notes SET status = 'replaced' WHERE id = $1", [e.id]);
    // The documents made from that version go out of date in the same step. The database does it (migration 017),
    // so it holds whichever code replaces a note, and this module never writes the documents table.
  }
  await q("UPDATE notes SET status = 'signed', signed_by = $1, signed_at = now(), signed_hash = $2 WHERE id = $3", [
    user.id,
    noteFingerprint(full),
    noteId,
  ]);
  await audit(q, user, "sign_note", { kind: "note", id: noteId }, `version ${full.note.version}`, [
    { field: "status", before: "draft", after: "signed" },
  ]);
}

/** A correction to a signed note: a new draft version that starts as a copy and must be signed again. */
export async function amendNote(q: Q, user: User, noteId: number): Promise<number> {
  mayEdit(user);
  const full = await getNote(q, noteId);
  if (full.note.status !== "signed") throw new Refused("Only the current signed note can be corrected.", 409);
  if ((await q("SELECT 1 FROM notes WHERE visit_id = $1 AND status = 'draft'", [full.note.visit_id])).length)
    throw new Refused("A correction is already in draft for this visit.", 409);
  const next = (
    await q(
      "INSERT INTO notes (org_id, visit_id, format, format_def, version, drafted_by) VALUES ($1,$2,$3,($4::text)::jsonb,$5,$6) RETURNING id",
      [
        user.orgId,
        full.note.visit_id,
        full.note.format,
        full.note.format_def ? JSON.stringify(full.note.format_def) : null,
        full.note.version + 1,
        full.note.drafted_by,
      ],
    )
  )[0];
  // The correction starts from the signed lines, so "what changed" for it means: changed since the signed version.
  await q(
    `INSERT INTO note_items (org_id, note_id, section, position, text, source, source_start, source_end, source_words, edited_by, edited_at, drafted_text)
    SELECT org_id, $1, section, position, text, source, source_start, source_end, source_words, edited_by, edited_at, text FROM note_items WHERE note_id = $2 AND removed_at IS NULL ORDER BY position, id`,
    [next.id, noteId],
  );
  await q("UPDATE notes SET draft_snapshot = ($1::text)::jsonb WHERE id = $2", [
    JSON.stringify(full.items.map((i) => ({ section: i.section, text: i.text }))),
    next.id,
  ]);
  for (const kind of FACT_KINDS) {
    const cols = [
      ...Object.values(KINDS[kind].fields).map((f) => f.column),
      ...(kind === "medication" ? ["new_as_said", "new_source_start", "new_source_end"] : []),
      "as_said",
      "source",
      "source_start",
      "source_end",
    ].join(", ");
    await q(
      `INSERT INTO ${KINDS[kind].table} (org_id, note_id, ${cols}) SELECT org_id, $1, ${cols} FROM ${KINDS[kind].table} WHERE note_id = $2 AND removed_at IS NULL ORDER BY id`,
      [next.id, noteId],
    );
  }
  await audit(q, user, "amend_note", { kind: "note", id: next.id }, `correction of version ${full.note.version}`);
  return next.id;
}

const doseText = (value: unknown, unit: unknown): string => `${Number(value)} ${unit ?? ""}`.trim();
/** One medicine as a line. A dose change says plainly which dose is current and which is new. */
export const sayMedication = (m: Row): string =>
  [
    m.name,
    m.dose_value != null ? `${m.new_dose_value != null ? "current " : ""}${doseText(m.dose_value, m.dose_unit)}` : null,
    m.new_dose_value != null ? `new ${doseText(m.new_dose_value, m.new_dose_unit ?? m.dose_unit)}` : null,
    m.route,
    m.frequency,
  ]
    .filter(Boolean)
    .join(", ");

const doseKey = (name: unknown): string => String(name).trim().toLowerCase();
/**
 * Medicines held as separate entries at different doses, so nothing says which is current. A new draft that does this
 * waits for a clinician; a note signed before the new-dose fields existed makes a document's list wait for a person.
 */
export function unclearDoses(rows: Array<{ name: unknown; dose_value: unknown }>): Set<string> {
  const seen = new Map<string, Set<number>>();
  for (const r of rows) {
    if (r.dose_value == null) continue;
    const key = doseKey(r.name);
    seen.set(key, (seen.get(key) ?? new Set()).add(Number(r.dose_value)));
  }
  return new Set([...seen].filter(([, doses]) => doses.size > 1).map(([key]) => key));
}

const sayFactLine: Record<FactKind, (r: Row) => string> = {
  medication: (m) => sayMedication(m),
  vital: (v) =>
    `${String(v.kind).replace(/_/g, " ")}: ${Number(v.value)}${v.value2 != null ? `/${Number(v.value2)}` : ""} ${String(v.unit).replace(/_/g, " ")}`,
  problem: (p) => p.description,
  planItem: (p) => `${String(p.kind).replace(/_/g, " ")}: ${p.description}${p.target ? ` (${p.target})` : ""}`,
};
const sourceSaid = (i: Row): string =>
  i.source === "transcript"
    ? `from the transcript: "${i.source_words}"`
    : i.source === "clinician"
      ? `typed or edited by ${i.edited_by_name ?? "a clinician"}`
      : i.source;

/**
 * THE SIGNED NOTE AS A WORD FILE: the note, its signature line, and after it the source of every line.
 * Only the current signed version leaves this way; a draft or a replaced version is refused.
 */
export async function exportNote(q: Q, user: User, noteId: number): Promise<{ fileName: string; docx: Buffer }> {
  requireApproval("export_note", user.role, true);
  const full = await getNote(q, noteId);
  requireIntact(full);
  if (full.note.status !== "signed")
    throw new Refused(
      full.note.status === "draft"
        ? "A note that is not signed cannot be exported."
        : "This version was replaced by a correction. Export the current signed version.",
      409,
    );
  const visit = await getVisit(q, full.note.visit_id);
  const org = (await q("SELECT name FROM orgs WHERE id = current_org_id()"))[0];
  const f = formatOf(full.note);
  const paras: Para[] = [
    { text: org.name, bold: true, size: 14, spaceAfter: 60 },
    { text: `${f.label} note, version ${full.note.version}`, bold: true, size: 13 },
    { text: `Patient: ${visit.given_name} ${visit.family_name}    Record number: ${visit.record_number}`, spaceAfter: 0 },
    { text: `Visit date: ${visit.visit_date}    Reason: ${visit.reason ?? "not stated"}` },
  ];
  for (const s of f.sections) {
    paras.push({ text: s.label, bold: true, spaceAfter: 60 });
    const items = full.items.filter((i) => i.section === s.key);
    for (const i of items) paras.push({ text: i.text, spaceAfter: 60 });
    if (!items.length) paras.push({ text: "Nothing was said for this section.", spaceAfter: 60 });
  }
  for (const k of FACT_KINDS) {
    if (!full.facts[k].length) continue;
    paras.push({ text: `${KINDS[k].label}s`, bold: true, spaceAfter: 60 });
    for (const r of full.facts[k]) paras.push({ text: sayFactLine[k](r), spaceAfter: 60 });
  }
  paras.push(
    { text: "" },
    {
      text: `Signed by ${full.note.signed_by_name}${full.note.signed_by_credentials ? `, ${full.note.signed_by_credentials}` : ""} on ${String(full.note.signed_at).slice(0, 16)}`,
      bold: true,
    },
    { text: `Drafted by: ${full.note.drafted_by}. Reviewed and signed by the clinician named above.` },
    { text: "Where each line came from", bold: true, size: 12, spaceAfter: 60 },
  );
  for (const i of full.items) paras.push({ text: `${i.text}  [${sourceSaid(i)}]`, size: 9, spaceAfter: 40 });
  await audit(q, user, "export_note", { kind: "note", id: noteId }, `version ${full.note.version}`);
  return {
    fileName: `note-${visit.record_number}-${visit.visit_date}-v${full.note.version}.docx`.replace(/[^A-Za-z0-9.-]+/g, "-").toLowerCase(),
    docx: makeDocx(paras),
  };
}

export const REMOVABLE = {
  item: "note_items",
  medication: "medications",
  vital: "vitals",
  problem: "problems",
  planItem: "plan_items",
} as const;
export type Removable = keyof typeof REMOVABLE;

/** What was removed from a draft and can be put back: lines and typed facts, newest first, with who removed each. */
export async function removedFrom(
  q: Q,
  noteId: number,
): Promise<Array<{ what: Removable; id: number; says: string; by: string | null; at: string }>> {
  const out: Array<{ what: Removable; id: number; says: string; by: string | null; at: string }> = [];
  const lines = await q(
    "SELECT i.id, i.text, u.name AS by, i.removed_at::text AS at FROM note_items i LEFT JOIN users u ON u.id = i.removed_by WHERE i.note_id = $1 AND i.removed_at IS NOT NULL ORDER BY i.removed_at DESC, i.id DESC",
    [noteId],
  );
  for (const r of lines) out.push({ what: "item", id: r.id, says: r.text, by: r.by, at: r.at });
  for (const kind of FACT_KINDS) {
    const rows = await q(
      `SELECT f.*, u.name AS removed_by_name, f.removed_at::text AS removed_at FROM ${KINDS[kind].table} f LEFT JOIN users u ON u.id = f.removed_by WHERE f.note_id = $1 AND f.removed_at IS NOT NULL ORDER BY f.removed_at DESC, f.id DESC`,
      [noteId],
    );
    for (const r of rows) out.push({ what: kind, id: r.id, says: sayFactLine[kind](r), by: r.removed_by_name, at: r.removed_at });
  }
  return out;
}

/** Put a removed line or typed fact back into its draft. */
export async function restore(q: Q, user: User, what: Removable, id: number): Promise<number> {
  mayEdit(user);
  const table = REMOVABLE[what];
  if (!table) throw new NotFound("Not found.");
  const row = await one(q, `SELECT note_id, removed_at FROM ${table} WHERE id = $1`, [id]);
  if (!row) throw new NotFound("That entry was not found.");
  await draftNote(q, row.note_id);
  if (row.removed_at) {
    await q(`UPDATE ${table} SET removed_at = NULL, removed_by = NULL WHERE id = $1`, [id]);
    await audit(
      q,
      user,
      "edit_note",
      { kind: "note", id: row.note_id },
      `${what === "item" ? "line" : KINDS[what].label.toLowerCase()} ${id} put back`,
      [{ field: "removed", before: true, after: false }],
    );
  }
  return row.note_id;
}
