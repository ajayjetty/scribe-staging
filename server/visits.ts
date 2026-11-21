/**
 * PATIENTS AND VISITS: the one place that writes the `patients` and `visits` tables.
 *
 * Every insert and update of those two tables is a function here. Callers check who may do it; these
 * functions take values already checked against the contract (server/kinds.ts) and change the row.
 * `scripts/check-one-write-path.mjs` fails the build if another file writes either table.
 */
import type { Q, Row } from "./db";
import { audit, changed } from "./audit";
import { Refused } from "./approvals";
import { insertSql, NotFound, NotValid, parseKind } from "./kinds";
import type { User } from "./notes";
import type { Mark } from "./transcribe/captions";

const one = async (q: Q, text: string, params: unknown[]): Promise<Row | undefined> => (await q(text, params))[0];

/** A new patient from values already checked by the contract (`parseKind("patient", ...)`). */
export async function createPatient(q: Q, orgId: number, cols: Record<string, unknown>): Promise<number> {
  const ins = insertSql("patients", { org_id: orgId, ...cols });
  return (await q(ins.text, ins.params))[0].id;
}

/** Change a patient's details to values already checked by the contract. False when there is no such patient here. */
export async function updatePatient(q: Q, patientId: number, cols: Record<string, unknown>): Promise<boolean> {
  const names = Object.keys(cols);
  const done = await q(
    `UPDATE patients SET ${names.map((n, i) => `${n} = $${i + 1}`).join(", ")} WHERE id = $${names.length + 1} RETURNING id`,
    [...names.map((n) => cols[n]), patientId],
  );
  return done.length > 0;
}

export type NewVisit = {
  orgId: number;
  /** The contract's columns: patient, clinician, date, type, reason, transcript. */
  cols: Record<string, unknown>;
  source: "typed" | "file" | "audio";
  transcribedBy?: string | null;
  kind?: "conversation" | "dictation";
  clinicianLabel?: string | null;
  marks?: Mark[] | null;
  createdBy: number;
};

export async function createVisit(q: Q, v: NewVisit): Promise<number> {
  const ins = insertSql("visits", {
    org_id: v.orgId,
    ...v.cols,
    transcript_source: v.source,
    transcribed_by: v.transcribedBy ?? null,
    transcript_kind: v.kind ?? "conversation",
    clinician_label: v.clinicianLabel ?? null,
    created_by: v.createdBy,
  });
  const id = (await q(ins.text, ins.params))[0].id as number;
  if (v.marks?.length) await setTranscriptMarks(q, id, v.marks);
  return id;
}

/** Where in the recording each part of the transcript was said. */
export async function setTranscriptMarks(q: Q, visitId: number, marks: Mark[]): Promise<void> {
  await q("UPDATE visits SET transcript_marks = ($1::text)::jsonb WHERE id = $2", [JSON.stringify(marks), visitId]);
}

/** Which speaker label is the clinician: a person's choice, or null for "not said". */
export async function setClinicianLabel(q: Q, visitId: number, label: string | null): Promise<void> {
  await q("UPDATE visits SET clinician_label = $1 WHERE id = $2", [label, visitId]);
}

export async function getVisit(q: Q, visitId: number): Promise<Row> {
  const v = await one(
    q,
    `SELECT v.*, v.visit_date::text AS visit_date, p.given_name, p.family_name, p.record_number, u.name AS clinician_name
    FROM visits v JOIN patients p ON p.id = v.patient_id JOIN users u ON u.id = v.clinician_id WHERE v.id = $1`,
    [visitId],
  );
  if (!v) throw new NotFound("That visit was not found.");
  return v;
}

/**
 * Change a visit's details. The date, type, reason and clinician can change until a note is signed. The transcript
 * can change only while no note exists, because every line of a note points at places in it.
 */
export async function editVisit(q: Q, user: User, visitId: number, input: Record<string, unknown>): Promise<void> {
  if (user.role === "admin") throw new Refused("You may not do this.");
  const visit = await getVisit(q, visitId);
  const notes = await q("SELECT status FROM notes WHERE visit_id = $1", [visitId]);
  if (notes.some((n) => n.status !== "draft"))
    throw new Refused("This visit has a signed note. Its details can no longer be changed.", 409);
  const transcript = String(input.transcript ?? "").trim() || visit.transcript;
  if (transcript !== visit.transcript && notes.length)
    throw new Refused(
      "The transcript cannot be changed once a note has been drafted from it. Its lines point at places in the transcript.",
      409,
    );
  const cols = parseKind("visit", { ...input, patientId: visit.patient_id, transcript });
  const clinician = await one(q, "SELECT 1 FROM users WHERE id = $1 AND role = 'clinician' AND removed_at IS NULL", [cols.clinician_id]);
  if (!clinician) throw new NotValid("Pick a clinician for the visit.");
  await q("UPDATE visits SET clinician_id = $1, visit_date = $2, visit_type = $3, reason = $4, transcript = $5 WHERE id = $6", [
    cols.clinician_id,
    cols.visit_date,
    cols.visit_type,
    cols.reason,
    cols.transcript,
    visitId,
  ]);
  await audit(
    q,
    user,
    "edit_visit",
    { kind: "visit", id: visitId },
    transcript !== visit.transcript ? "details and transcript" : "details",
    changed(visit, cols, ["clinician_id", "visit_date", "visit_type", "reason", "transcript"]),
  );
}
