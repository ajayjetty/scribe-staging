/**
 * MEETING TO TASKS (roadmap item 17): the one place that writes `meetings`, `meeting_patients`, `meeting_items`
 * and `tasks`.
 *
 * A call or meeting notes become proposed tasks, follow-ups and patient record updates. Each one carries the
 * exact words it came from; one whose words are not found cannot be accepted. Nothing is applied and nothing
 * is sent on its own: a person accepts or drops each item. A record update changes the patient record only
 * when it is accepted, and the audit trail keeps the value before, the value after and the words. The
 * database refuses the same things (migrations/025_meetings.sql).
 */
import type { Q, Row } from "./db";
import { audit } from "./audit";
import { Refused, requireApproval } from "./approvals";
import { NotFound, NotValid } from "./kinds";
import { figuresNotIn, locate } from "./provenance";
import { updatePatient } from "./visits";
import { MEETING_FIELDS, type MeetingItem, type Named } from "./model/types";
import type { User } from "./notes";

const MEETING_KINDS = ["huddle", "phone_call", "staff_meeting", "other"] as const;
const FIELD_LABEL: Record<(typeof MEETING_FIELDS)[number], string> = { phone: "Phone", insurer_name: "Insurer", member_id: "Member id" };
export const fieldLabel = (f: string): string => FIELD_LABEL[f as keyof typeof FIELD_LABEL] ?? f;

export type NewMeeting = { kind: string; title: string; heldOn: string; transcript: string; patientIds: number[] };

export async function createMeeting(q: Q, user: User, m: NewMeeting): Promise<number> {
  if (!(MEETING_KINDS as readonly string[]).includes(m.kind)) throw new NotValid("Pick what kind of meeting it was.");
  const title = m.title.trim(),
    transcript = m.transcript.trim();
  if (!title || title.length > 200) throw new NotValid("Give the meeting a title of at most 200 characters.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(m.heldOn)) throw new NotValid("Give the date the meeting was held.");
  if (!transcript) throw new NotValid("Paste the notes or the transcript of the meeting.");
  const id = (
    await q("INSERT INTO meetings (org_id, kind, title, held_on, transcript, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [
      user.orgId,
      m.kind,
      title,
      m.heldOn,
      transcript,
      user.id,
    ])
  )[0].id as number;
  for (const p of [...new Set(m.patientIds)]) {
    // The wall hides another organisation's patients, so an id from elsewhere is simply not found.
    if (!(await q("SELECT 1 FROM patients WHERE id = $1", [p])).length) throw new NotFound("That patient was not found.");
    await q("INSERT INTO meeting_patients (org_id, meeting_id, patient_id) VALUES ($1,$2,$3)", [user.orgId, id, p]);
  }
  await audit(q, user, "create_meeting", { kind: "meeting", id }, title);
  return id;
}

export const listMeetings = (q: Q): Promise<Row[]> =>
  q(`SELECT m.id, m.kind, m.title, m.held_on::text AS held_on, m.drafted_at,
    (SELECT count(*)::int FROM meeting_items i WHERE i.meeting_id = m.id AND i.state = 'proposed') AS open_items
    FROM meetings m ORDER BY m.held_on DESC, m.id DESC`);

export type MeetingView = { meeting: Row; patients: Row[]; people: Row[]; items: Row[] };

export async function getMeeting(q: Q, id: number): Promise<MeetingView> {
  const meeting = (await q("SELECT *, held_on::text AS held_on FROM meetings WHERE id = $1", [id]))[0];
  if (!meeting) throw new NotFound("That meeting was not found.");
  const patients = await q(
    `SELECT p.id, p.given_name, p.family_name, p.record_number, p.phone, p.insurer_name, p.member_id
     FROM meeting_patients mp JOIN patients p ON p.id = mp.patient_id WHERE mp.meeting_id = $1 ORDER BY p.family_name, p.id`,
    [id],
  );
  const people = await q("SELECT id, name, role FROM users WHERE removed_at IS NULL ORDER BY name, id");
  const items = await q("SELECT *, due_on::text AS due_on FROM meeting_items WHERE meeting_id = $1 ORDER BY id", [id]);
  return { meeting, patients, people, items };
}

export const patientName = (p: Row): string => `${p.given_name} ${p.family_name}`;

/** What the model is told about who is who: names with ids, so its answer names ids that code checks. */
export function namesFor(v: MeetingView): { people: Named[]; patients: Named[] } {
  return {
    people: v.people.map((p) => ({ id: p.id, name: p.name })),
    patients: v.patients.map((p) => ({ id: p.id, name: patientName(p) })),
  };
}

/** Keeps the model's proposals, each checked against the transcript. Drafted once per meeting. */
export async function storeMeetingDraft(q: Q, user: User, meetingId: number, drafted: MeetingItem[]): Promise<number> {
  const v = await getMeeting(q, meetingId);
  if (v.meeting.drafted_at) throw new Refused("This meeting was already drafted.", 409);
  const people = new Set(v.people.map((p) => p.id as number));
  const patients = new Set(v.patients.map((p) => p.id as number));
  const transcript: string = v.meeting.transcript;
  for (const d of drafted) {
    const span = locate(d.quote, transcript);
    const isUpdate = d.kind === "record_update";
    const newValue = isUpdate ? (d.newValue ?? "").trim() : null;
    const field = isUpdate ? d.field : null;
    // Untraced when the words are not found, when the line states a number its words do not hold, or when a
    // record update's new value is not in its own words. A person fixes or drops it; it cannot be accepted.
    const traced =
      span != null &&
      figuresNotIn(d.text, d.quote).length === 0 &&
      (!isUpdate || (!!field && !!newValue && d.quote.toLowerCase().includes(newValue.toLowerCase())));
    // A record update with nothing to change is kept as a follow-up for a person to read, never as a change.
    const kind = isUpdate && (!field || !newValue) ? "follow_up" : d.kind;
    const patientId = d.patientId != null && patients.has(d.patientId) ? d.patientId : null;
    const target = patientId != null ? v.patients.find((p) => p.id === patientId) : null;
    await q(
      `INSERT INTO meeting_items (org_id, meeting_id, kind, text, assignee_id, patient_id, field, old_value, new_value, quote, quote_start, quote_end, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        user.orgId,
        meetingId,
        kind,
        d.text.trim().slice(0, 1000) || "(empty)",
        d.assigneeId != null && people.has(d.assigneeId) ? d.assigneeId : null,
        patientId,
        kind === "record_update" ? field : null,
        kind === "record_update" && target && field ? (target[field] ?? null) : null,
        kind === "record_update" ? newValue!.slice(0, 200) : null,
        d.quote,
        span?.start ?? null,
        span?.end ?? null,
        traced ? "transcript" : "untraced",
      ],
    );
  }
  await q("UPDATE meetings SET drafted_at = now() WHERE id = $1", [meetingId]);
  await audit(q, user, "draft_meeting", { kind: "meeting", id: meetingId }, `${drafted.length} proposed`);
  return drafted.length;
}

async function proposed(q: Q, itemId: number): Promise<Row> {
  const item = (await q("SELECT * FROM meeting_items WHERE id = $1", [itemId]))[0];
  if (!item) throw new NotFound("That item was not found.");
  if (item.state !== "proposed") throw new Refused("This item was already decided.", 409);
  return item;
}

export type ItemEdits = { text?: string; assigneeId?: number | null; dueOn?: string | null; patientId?: number | null };

/**
 * Accept one proposal, with the person's own changes to its words, assignee, due date or patient. A task or
 * follow-up goes on the task list; a record update changes the patient record now, and only now.
 */
export async function acceptItem(q: Q, user: User, itemId: number, saidYes: boolean, edits: ItemEdits = {}): Promise<void> {
  requireApproval("accept_meeting_item", user.role, saidYes);
  const item = await proposed(q, itemId);
  if (item.source === "untraced")
    throw new Refused("The words of this item are not found in the meeting. Drop it, or add it by hand as a task.", 400);
  const text = edits.text?.trim() || item.text;
  if (text.length > 1000) throw new NotValid("Keep the item to at most 1000 characters.");
  if (edits.dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(edits.dueOn)) throw new NotValid("Give the due date as a date.");
  const assigneeId = edits.assigneeId !== undefined ? edits.assigneeId : item.assignee_id;
  const dueOn = edits.dueOn !== undefined ? edits.dueOn || null : item.due_on;
  const patientId = edits.patientId !== undefined ? edits.patientId : item.patient_id;
  // A changed record update keeps its words: only who it is about may be picked. Its new value stays what was said.
  if (item.kind === "record_update" && edits.text && edits.text.trim() !== item.text)
    throw new Refused("A record update's words cannot be changed. Drop it and change the record by hand.", 400);
  if (item.kind === "record_update" && patientId == null) throw new Refused("Pick the patient this change is for.", 400);
  let before: unknown = null;
  if (item.kind === "record_update") {
    const p = (await q(`SELECT ${item.field} AS v FROM patients WHERE id = $1`, [patientId]))[0];
    if (!p) throw new NotFound("That patient was not found.");
    before = p.v ?? null;
  }
  await q(
    `UPDATE meeting_items SET text = $1, assignee_id = $2, due_on = $3, patient_id = $4, old_value = $5,
       state = 'accepted', decided_by = $6, decided_at = now() WHERE id = $7`,
    [text, assigneeId, dueOn, patientId, item.kind === "record_update" ? before : null, user.id, itemId],
  );
  if (item.kind === "record_update") {
    await updatePatient(q, patientId, { [item.field]: item.new_value });
    await audit(q, user, "edit_patient", { kind: "patient", id: patientId }, `From meeting ${item.meeting_id}: "${item.quote}"`, [
      { field: item.field, before, after: item.new_value },
    ]);
  } else {
    await q("INSERT INTO tasks (org_id, item_id, kind, text, assignee_id, due_on, patient_id) VALUES ($1,$2,$3,$4,$5,$6,$7)", [
      user.orgId,
      itemId,
      item.kind,
      text,
      assigneeId,
      dueOn,
      patientId,
    ]);
  }
  await audit(q, user, "accept_meeting_item", { kind: "meeting_item", id: itemId }, text);
}

/** Drop one proposal. Nothing changes anywhere else. */
export async function dropItem(q: Q, user: User, itemId: number): Promise<void> {
  if (user.role === "admin") throw new Refused("Clinicians and staff decide what a meeting drafted.");
  const item = await proposed(q, itemId);
  await q("UPDATE meeting_items SET state = 'dropped', decided_by = $1, decided_at = now() WHERE id = $2", [user.id, itemId]);
  await audit(q, user, "drop_meeting_item", { kind: "meeting_item", id: itemId }, item.text);
}

export const listTasks = (q: Q, userId: number): Promise<Row[]> =>
  q(
    `SELECT t.*, t.due_on::text AS due_on, u.name AS assignee, p.given_name, p.family_name, i.meeting_id, i.quote, m.title AS meeting_title
     FROM tasks t JOIN meeting_items i ON i.id = t.item_id JOIN meetings m ON m.id = i.meeting_id
     LEFT JOIN users u ON u.id = t.assignee_id LEFT JOIN patients p ON p.id = t.patient_id
     WHERE t.state = 'open' ORDER BY (t.assignee_id = $1) IS TRUE DESC, t.due_on NULLS LAST, t.id`,
    [userId],
  );

/** Marks a task done or dropped. Never deleted. */
export async function closeTask(q: Q, user: User, taskId: number, how: "done" | "dropped"): Promise<void> {
  const t = (await q("SELECT * FROM tasks WHERE id = $1", [taskId]))[0];
  if (!t) throw new NotFound("That task was not found.");
  if (t.state !== "open") throw new Refused("This task is already closed.", 409);
  await q("UPDATE tasks SET state = $1, closed_by = $2, closed_at = now() WHERE id = $3", [how, user.id, taskId]);
  await audit(q, user, "close_task", { kind: "task", id: taskId }, `${how}: ${t.text}`);
}
