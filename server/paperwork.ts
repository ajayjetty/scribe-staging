/**
 * THE PAPERWORK THAT FOLLOWS A SIGNED NOTE: referral letters, prior-authorization letters, visit
 * summaries. Each is a Word template with blanks; each blank is mapped to a field; each field is
 * filled by code from a typed record or from the signed note's own lines, and stored as a row with
 * its source. Nothing here calls a model except the optional plain-language rewrite, whose every
 * sentence is checked against the note.
 *
 * Every function runs inside the wall.
 */
import type { Q, Row } from "./db";
import { audit, changed } from "./audit";
import { fingerprint, Refused, requireApproval } from "./approvals";
import { makeDocx, type Para } from "./docxBuild";
import { fillDocx, letterheadWords, nameUnderscores, repeatedRows, repeatRows, textOf, wordText } from "./engine/docx";
import { checkFilled, type Check, type FilledField } from "./engine/verify";
import { formatOf, NotValid, type Part, NotFound, PLAN_KINDS, KINDS } from "./kinds";
import { getRecipient } from "./recipients";
import { getNote, requireIntact, sayMedication, unclearDoses, type FullNote, type User } from "./notes";
import { figuresNotIn, locate } from "./provenance";
import { fillPdf, isPdf, pdfFields } from "./pdfForms";
import type { PlainLine } from "./model/types";

export const TEMPLATE_KINDS = [
  "referral_letter",
  "prior_authorization_letter",
  "patient_summary",
  "work_or_school_note",
  "results_letter",
  "equipment_order",
  "lab_requisition",
  "records_request",
  "other",
] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];
export const TEMPLATE_KIND_LABEL: Record<TemplateKind, string> = {
  referral_letter: "Referral letter",
  prior_authorization_letter: "Prior-authorization letter",
  patient_summary: "Visit summary for the patient",
  work_or_school_note: "Work or school note",
  results_letter: "Results letter",
  equipment_order: "Medical equipment order",
  lab_requisition: "Lab requisition",
  records_request: "Request for records",
  other: "Other",
};

// ── The fields a blank can be mapped to ─────────────────────────────────────────────────────────

/** `recipient`: who the letter goes to, when a person picked one from the directory. */
export type Context = { org: Row; patient: Row; visit: Row; clinician: Row; full: FullNote; plain?: PlainLine[]; recipient?: Row };
export type Filled = { value: string | null; source: "record" | "note" | "untraced"; ref: string; words?: string | null };

const record = (ref: string, value: unknown): Filled => ({
  value: value == null || String(value).trim() === "" ? null : String(value),
  source: "record",
  ref,
});

function linesOfPart(ctx: Context, parts: Part[]): Row[] {
  const sections = formatOf(ctx.full.note)
    .sections.filter((s) => parts.includes(s.part))
    .map((s) => s.key);
  return ctx.full.items.filter((i) => sections.includes(i.section));
}
function fromLines(ctx: Context, parts: Part[], ref: string): Filled {
  const lines = linesOfPart(ctx, parts);
  return {
    value: lines.length ? lines.map((l) => l.text).join("\n") : null,
    source: "note",
    ref,
    words: lines.map((l) => l.text).join(" | ") || null,
  };
}
function fromFacts(rows: Row[], ref: string, say: (r: Row) => string): Filled {
  return {
    value: rows.length ? rows.map(say).join("\n") : null,
    source: "note",
    ref,
    words:
      rows
        .map((r) => r.as_said)
        .filter(Boolean)
        .join(" | ") || null,
  };
}
function planOf(ctx: Context, kind: string, column: "target" | "description"): Filled {
  const rows = ctx.full.facts.planItem.filter((p) => p.kind === kind);
  const vals = rows.map((r) => r[column] ?? (column === "target" ? null : r.description)).filter(Boolean);
  return {
    value: vals.length ? vals.join("\n") : null,
    source: "note",
    ref: `plan_items.${kind}.${column}`,
    words:
      rows
        .map((r) => r.as_said)
        .filter(Boolean)
        .join(" | ") || null,
  };
}

const num = (v: unknown): string => String(Number(v));
const VITAL_LABEL: Record<string, string> = {
  blood_pressure: "Blood pressure",
  heart_rate: "Heart rate",
  temperature: "Temperature",
  respiratory_rate: "Respiratory rate",
  oxygen_saturation: "Oxygen saturation",
  weight: "Weight",
  height: "Height",
};
export const sayVital = (v: Row): string =>
  `${VITAL_LABEL[v.kind] ?? v.kind}: ${num(v.value)}${v.value2 != null ? `/${num(v.value2)}` : ""} ${String(v.unit).replace(/_/g, " ")}`;
export const FIELDS: Record<string, { label: string; fill: (ctx: Context) => Filled }> = {
  "org.name": { label: "Organisation name", fill: (c) => record("orgs.name", c.org.name) },
  "org.address": { label: "Organisation address", fill: (c) => record("orgs.address", c.org.address) },
  "org.phone": { label: "Organisation phone", fill: (c) => record("orgs.phone", c.org.phone) },
  "patient.fullName": {
    label: "Patient name",
    fill: (c) => record("patients.given_name, family_name", `${c.patient.given_name} ${c.patient.family_name}`),
  },
  "patient.dateOfBirth": { label: "Patient date of birth", fill: (c) => record("patients.date_of_birth", c.patient.date_of_birth) },
  "patient.recordNumber": { label: "Patient record number", fill: (c) => record("patients.record_number", c.patient.record_number) },
  "patient.phone": { label: "Patient phone", fill: (c) => record("patients.phone", c.patient.phone) },
  "patient.insurerName": { label: "Insurer", fill: (c) => record("patients.insurer_name", c.patient.insurer_name) },
  "patient.memberId": { label: "Insurance member id", fill: (c) => record("patients.member_id", c.patient.member_id) },
  "clinician.name": { label: "Clinician name", fill: (c) => record("users.name", c.clinician.name) },
  "clinician.credentials": { label: "Clinician credentials", fill: (c) => record("users.credentials", c.clinician.credentials) },
  "visit.date": { label: "Visit date", fill: (c) => record("visits.visit_date", c.visit.visit_date) },
  "visit.reason": { label: "Reason for visit", fill: (c) => record("visits.reason", c.visit.reason) },
  "note.signedOn": {
    label: "Date the note was signed",
    fill: (c) => record("notes.signed_at", String(c.full.note.signed_at ?? "").slice(0, 10)),
  },
  "note.history": { label: "History (from the note)", fill: (c) => fromLines(c, ["history"], "note_items: history") },
  "note.exam": { label: "Exam findings (from the note)", fill: (c) => fromLines(c, ["exam"], "note_items: exam") },
  "note.assessment": { label: "Assessment (from the note)", fill: (c) => fromLines(c, ["assessment"], "note_items: assessment") },
  "note.plan": { label: "Plan (from the note)", fill: (c) => fromLines(c, ["plan"], "note_items: plan") },
  "note.clinicalSummary": {
    label: "History, exam and assessment together",
    fill: (c) => fromLines(c, ["history", "exam", "assessment"], "note_items: history, exam, assessment"),
  },
  "note.problems": { label: "Problems listed", fill: (c) => fromFacts(c.full.facts.problem, "problems", (p) => p.description) },
  "note.medications": {
    label: "Medications listed",
    fill: (c) => {
      const rows = c.full.facts.medication;
      const filled = fromFacts(rows, "medications", sayMedication);
      const said =
        rows
          .flatMap((r) => [r.as_said, r.new_as_said])
          .filter(Boolean)
          .join(" | ") || null;
      // Two entries at different doses, from a note made before the typed new dose: a person must say which is right.
      return {
        ...filled,
        words: said,
        source: unclearDoses(rows as Array<{ name: unknown; dose_value: unknown }>).size ? "untraced" : filled.source,
      };
    },
  },
  "note.vitals": { label: "Vitals listed", fill: (c) => fromFacts(c.full.facts.vital, "vitals", sayVital) },
  "plan.referral.target": { label: "Referred to (specialty)", fill: (c) => planOf(c, "referral", "target") },
  "plan.referral.reason": { label: "Reason for referral", fill: (c) => planOf(c, "referral", "description") },
  "plan.priorAuth.service": { label: "Service needing authorization", fill: (c) => planOf(c, "prior_authorization", "target") },
  "plan.followUp": { label: "Follow up", fill: (c) => planOf(c, "follow_up", "description") },
  "plan.instructions": { label: "Instructions for the patient", fill: (c) => planOf(c, "instruction", "description") },
  "plan.tests": { label: "Tests ordered", fill: (c) => planOf(c, "test", "description") },
  "recipient.name": { label: "Recipient name", fill: (c) => record("recipients.name", c.recipient?.name) },
  "recipient.specialty": { label: "Recipient specialty", fill: (c) => record("recipients.specialty", c.recipient?.specialty) },
  "recipient.address": { label: "Recipient address", fill: (c) => record("recipients.address", c.recipient?.address) },
  "recipient.phone": { label: "Recipient phone", fill: (c) => record("recipients.phone", c.recipient?.phone) },
  "recipient.fax": { label: "Recipient fax", fill: (c) => record("recipients.fax", c.recipient?.fax) },
  "document.date": {
    label: "Date this document was made",
    fill: () => record("the day it was filled", new Date().toISOString().slice(0, 10)),
  },
  "summary.plain": {
    label: "Plain-language summary (rewritten from the note, each sentence checked against it)",
    fill: (c) => {
      const lines = c.plain ?? [];
      if (!lines.length) return { value: null, source: "note", ref: "note_items: assessment, plan" };
      // Each sentence must point at words that really are in the signed note. One that does not makes the whole blank untraced.
      const noteText = c.full.items.map((i) => i.text).join("\n");
      const allFound = lines.every((l) => locate(l.quote, noteText) && !figuresNotIn(l.text, l.quote).length);
      return {
        value: lines.map((l) => l.text).join("\n"),
        source: allFound ? "note" : "untraced",
        ref: "note_items: assessment, plan",
        words: lines.map((l) => l.quote).join(" | "),
      };
    },
  },
};

/** The note lines a plain-language summary is written from. */
export const plainSourceLines = (full: FullNote): string[] => {
  const sections = formatOf(full.note)
    .sections.filter((s) => s.part === "assessment" || s.part === "plan")
    .map((s) => s.key);
  return full.items.filter((i) => sections.includes(i.section)).map((i) => i.text);
};

// ── Templates ───────────────────────────────────────────────────────────────────────────────────

/**
 * Optional blocks: [[clause:referral]] ... [[/clause]] is kept only when the note has a plan item of that kind.
 * The kind is a typed plan kind, never a reading of words. Gives back the kinds a file names.
 */
const CLAUSE_NAMED = /\[\[clause:([^\[\]\n]*)\]\]/gi;
function clausesIn(docx: Buffer): string[] {
  return [...new Set([...textOf(docx).matchAll(CLAUSE_NAMED)].map((m) => m[1].toLowerCase()))];
}

/** What each column of a repeated table row holds. A value nobody stated says so: in a list, that is the truth, not a gap to type. */
const ROWS: Record<string, Record<string, (r: Row) => string | null>> = {
  medication: {
    Name: (m) => m.name,
    Dose: (m) => (m.dose_value != null ? `${num(m.dose_value)} ${m.dose_unit ?? ""}`.trim() : null),
    "New Dose": (m) => (m.new_dose_value != null ? `${num(m.new_dose_value)} ${m.new_dose_unit ?? m.dose_unit ?? ""}`.trim() : null),
    Route: (m) => m.route,
    Frequency: (m) => m.frequency,
  },
  problem: { Problem: (p) => p.description },
};
const ROW_KINDS = Object.keys(ROWS);
type NoteParts = { planKinds: string[]; rows: Record<string, Row[]> };

/** The file as this note shapes it: optional blocks kept or taken out, and list rows repeated. A file with neither is given back as it is. */
function forNote(docx: Buffer, parts: NoteParts): Buffer {
  const kept = clausesIn(docx).length ? fillDocx(docx, {}, parts.planKinds).buffer : docx;
  return repeatRows(kept, Object.fromEntries(ROW_KINDS.map((k) => [k, (parts.rows[k] ?? []).length])));
}

/** What fills a blank in a repeated row, like "[Dose #2]": that entry's own value, with its own source words. */
function rowValue(token: string, parts: NoteParts): (Filled & { label: string }) | null {
  const m = token.match(/^\[(.+) #(\d+)\]$/);
  const kind = m && ROW_KINDS.find((k) => ROWS[k][m[1]]);
  if (!m || !kind) return null;
  const rows = parts.rows[kind] ?? [];
  const r = rows[Number(m[2]) - 1];
  if (!r) return null;
  const unclear =
    kind === "medication" && unclearDoses(rows as Array<{ name: unknown; dose_value: unknown }>).has(String(r.name).trim().toLowerCase());
  return {
    value: ROWS[kind][m[1]](r) ?? "not stated",
    source: unclear ? "untraced" : "note",
    ref: kind === "medication" ? "medications" : "problems",
    words: (m[1] === "New Dose" ? r.new_as_said : r.as_said) ?? null,
    label: `${KINDS[kind as "medication" | "problem"].label} ${m[2]}: ${m[1].toLowerCase()}`,
  };
}
async function partsOf(q: Q, noteId: number): Promise<NoteParts> {
  return {
    planKinds: (await q("SELECT DISTINCT kind FROM plan_items WHERE note_id = $1 AND removed_at IS NULL", [noteId])).map((r) => r.kind),
    rows: {
      medication: await q("SELECT * FROM medications WHERE note_id = $1 AND removed_at IS NULL ORDER BY id", [noteId]),
      problem: await q("SELECT * FROM problems WHERE note_id = $1 AND removed_at IS NULL ORDER BY id", [noteId]),
    },
  };
}

/** Blanks are written in square brackets: [Patient Name]. A format a blank is written in, never a reading of words. */
/** A template as its list rows look with no entries, so the blanks inside them are not offered for mapping. */
const forRows = (docx: Buffer): Buffer => repeatRows(docx, {});

export function blanksOf(docx: Buffer): string[] {
  const seen = new Set<string>();
  for (const m of `${textOf(docx)}\n${letterheadWords(docx)}`
    .replace(CLAUSE_NAMED, "")
    .replace(/\[\[\/clause\]\]/gi, "")
    .matchAll(/\[[^\[\]\n]{1,80}\]/g))
    seen.add(m[0]);
  return [...seen];
}

const STANDARD: Record<string, string> = {
  "[Clinic Name]": "org.name",
  "[Clinic Address]": "org.address",
  "[Clinic Phone]": "org.phone",
  "[Patient Name]": "patient.fullName",
  "[Date of Birth]": "patient.dateOfBirth",
  "[Record Number]": "patient.recordNumber",
  "[Insurer]": "patient.insurerName",
  "[Member ID]": "patient.memberId",
  "[Recipient Name]": "recipient.name",
  "[Recipient Specialty]": "recipient.specialty",
  "[Recipient Address]": "recipient.address",
  "[Recipient Phone]": "recipient.phone",
  "[Recipient Fax]": "recipient.fax",
  "[Clinician Name]": "clinician.name",
  "[Clinician Credentials]": "clinician.credentials",
  "[Visit Date]": "visit.date",
  "[Reason for Visit]": "visit.reason",
  "[Date Signed]": "note.signedOn",
  "[History]": "note.history",
  "[Exam Findings]": "note.exam",
  "[Assessment]": "note.assessment",
  "[Plan]": "note.plan",
  "[Clinical Summary]": "note.clinicalSummary",
  "[Problems]": "note.problems",
  "[Medications]": "note.medications",
  "[Vitals]": "note.vitals",
  "[Referred To]": "plan.referral.target",
  "[Reason for Referral]": "plan.referral.reason",
  "[Service Requested]": "plan.priorAuth.service",
  "[Follow Up]": "plan.followUp",
  "[Instructions]": "plan.instructions",
  "[Plain Summary]": "summary.plain",
  "[Tests Ordered]": "plan.tests",
  "[Date Written]": "document.date",
  "[Patient Phone]": "patient.phone",
};
/** The field a blank is mapped to when its words are one of the standard blank names; the admin confirms or changes the map. */
const standardMap = (tokens: string[]): Record<string, string> =>
  Object.fromEntries(tokens.filter((t) => STANDARD[t]).map((t) => [t, STANDARD[t]]));

const plainName = (t: string): string => t.toLowerCase().replace(/[^a-z0-9]/g, "");
const STANDARD_PLAIN = Object.fromEntries(Object.entries(STANDARD).map(([k, v]) => [plainName(k), v]));
/** The same for a PDF form's field names: "PatientName", "patient_name" and "Patient Name" all mean the standard blank [Patient Name]. */
export const standardPdfMap = (names: string[]): Record<string, string> =>
  Object.fromEntries(names.filter((n) => STANDARD_PLAIN[plainName(n)]).map((n) => [n, STANDARD_PLAIN[plainName(n)]]));

const head: Para[] = [
  { text: "[Clinic Name]", bold: true, size: 14, spaceAfter: 0 },
  { text: "[Clinic Address]", spaceAfter: 0 },
  { text: "[Clinic Phone]", spaceAfter: 320 },
];
const sign: Para[] = [
  { text: "Sincerely,", spaceAfter: 320 },
  { text: "[Clinician Name], [Clinician Credentials]", spaceAfter: 0 },
  { text: "Note signed on [Date Signed]" },
];
const h = (text: string): Para => ({ text, bold: true, spaceAfter: 60 });

const DEFAULT_TEMPLATES: Array<{ name: string; kind: TemplateKind; paras: Para[] }> = [
  {
    name: "Referral letter",
    kind: "referral_letter",
    paras: [
      ...head,
      { text: "Referral", bold: true, size: 13 },
      { text: "To: [Referred To]" },
      { text: "Patient: [Patient Name]    Date of birth: [Date of Birth]    Record number: [Record Number]" },
      { text: "Insurer: [Insurer]    Member ID: [Member ID]" },
      { text: "Date of visit: [Visit Date]" },
      h("Reason for referral"),
      { text: "[Reason for Referral]" },
      h("History"),
      { text: "[History]" },
      h("Exam findings"),
      { text: "[Exam Findings]" },
      h("Assessment"),
      { text: "[Assessment]" },
      h("Current medications"),
      { text: "[Medications]" },
      { text: "Thank you for seeing this patient." },
      ...sign,
    ],
  },
  {
    name: "Prior-authorization letter",
    kind: "prior_authorization_letter",
    paras: [
      ...head,
      { text: "Request for prior authorization", bold: true, size: 13 },
      { text: "To: [Insurer]" },
      { text: "Patient: [Patient Name]    Date of birth: [Date of Birth]    Member ID: [Member ID]" },
      { text: "Date of visit: [Visit Date]" },
      h("Service requested"),
      { text: "[Service Requested]" },
      h("Clinical summary from the signed visit note"),
      { text: "[Clinical Summary]" },
      h("Plan"),
      { text: "[Plan]" },
      { text: "Please contact our office at [Clinic Phone] with any questions." },
      ...sign,
    ],
  },
  {
    name: "Visit summary for the patient",
    kind: "patient_summary",
    paras: [
      ...head,
      { text: "Your visit summary", bold: true, size: 13 },
      { text: "For: [Patient Name]" },
      { text: "Visit date: [Visit Date]    Seen by: [Clinician Name], [Clinician Credentials]" },
      h("What your clinician recorded and what happens next"),
      { text: "[Plain Summary]" },
      h("Your medications as listed at this visit"),
      { text: "[Medications]" },
      h("Follow up"),
      { text: "[Follow Up]" },
      {
        text: "This summary was prepared from the note your clinician signed. If anything here is unclear or looks wrong, call us at [Clinic Phone].",
      },
    ],
  },
  {
    name: "Work or school note",
    kind: "work_or_school_note",
    paras: [
      ...head,
      { text: "[Date Written]" },
      { text: "To whom it may concern," },
      { text: "[Patient Name] was seen at our office on [Visit Date]." },
      h("May return on"),
      { text: "[Return Date]" },
      h("Limits, if any"),
      { text: "[Activity Limits]" },
      { text: "Please contact our office at [Clinic Phone] with any questions. No other health information is given in this note." },
      ...sign,
    ],
  },
  {
    name: "Results letter",
    kind: "results_letter",
    paras: [
      ...head,
      { text: "[Date Written]" },
      { text: "Dear [Patient Name]," },
      { text: "Here is what was found at your visit on [Visit Date], as recorded in the note your clinician signed." },
      h("Findings and results"),
      { text: "[Exam Findings]" },
      h("What your clinician recorded"),
      { text: "[Assessment]" },
      h("What happens next"),
      { text: "[Plan]" },
      { text: "If you have questions, call us at [Clinic Phone]." },
      ...sign,
    ],
  },
  {
    name: "Medical equipment order",
    kind: "equipment_order",
    paras: [
      ...head,
      { text: "Order for medical equipment", bold: true, size: 13 },
      { text: "Patient: [Patient Name]    Date of birth: [Date of Birth]    Phone: [Patient Phone]" },
      { text: "Insurer: [Insurer]    Member ID: [Member ID]" },
      h("Equipment ordered"),
      { text: "[Equipment Ordered]" },
      h("How long it is needed"),
      { text: "[Length of Need]" },
      h("Assessment from the signed visit note of [Visit Date]"),
      { text: "[Assessment]" },
      h("Exam findings"),
      { text: "[Exam Findings]" },
      ...sign,
    ],
  },
  {
    name: "Lab requisition",
    kind: "lab_requisition",
    paras: [
      ...head,
      { text: "Lab requisition", bold: true, size: 13 },
      { text: "Patient: [Patient Name]    Date of birth: [Date of Birth]    Record number: [Record Number]" },
      { text: "Insurer: [Insurer]    Member ID: [Member ID]" },
      { text: "Ordered at the visit of [Visit Date] by [Clinician Name], [Clinician Credentials]" },
      h("Tests ordered"),
      { text: "[Tests Ordered]" },
      h("Assessment recorded at the visit"),
      { text: "[Assessment]" },
      h("Current medications"),
      { text: "[Medications]" },
      { text: "Note signed on [Date Signed]" },
    ],
  },
  {
    name: "Request for records",
    kind: "records_request",
    paras: [
      ...head,
      { text: "[Date Written]" },
      { text: "Request for records", bold: true, size: 13 },
      { text: "To: [Records Held By]" },
      { text: "Patient: [Patient Name]    Date of birth: [Date of Birth]" },
      h("Records requested"),
      { text: "[Records Requested]" },
      h("Reason"),
      { text: "[Reason for Visit]" },
      {
        text: "Please send the records to [Clinic Name], [Clinic Address], or call [Clinic Phone]. The patient's signed authorization is attached separately.",
      },
      ...sign,
    ],
  },
];

/**
 * WHICH DOCUMENTS A SIGNED NOTE CALLS FOR, from its typed plan items alone: a referral said aloud calls for a
 * referral letter, a prior authorization for that letter, a test for a lab requisition, and every visit for a
 * patient summary. A suggestion only: a person decides which to fill.
 */
export function documentsCalledFor(full: FullNote): Array<{ kind: TemplateKind; why: string }> {
  const said = (kind: string): string | null =>
    full.facts.planItem.find((p) => p.kind === kind)?.as_said ??
    (full.facts.planItem.some((p) => p.kind === kind) ? "a plan item typed by the clinician" : null);
  const out: Array<{ kind: TemplateKind; why: string }> = [];
  for (const [plan, kind] of [
    ["referral", "referral_letter"],
    ["prior_authorization", "prior_authorization_letter"],
    ["test", "lab_requisition"],
  ] as const) {
    const why = said(plan);
    if (why) out.push({ kind, why });
  }
  out.push({ kind: "patient_summary", why: "every signed visit" });
  return out;
}

export async function addTemplate(
  q: Q,
  user: User,
  name: string,
  kind: TemplateKind,
  file: Buffer,
  map?: Record<string, string>,
): Promise<number> {
  if (user.role !== "admin") throw new Refused("Only an admin can add templates.");
  if (!name.trim()) throw new NotValid("Give the template a name.");
  if (!(TEMPLATE_KINDS as readonly string[]).includes(kind)) throw new NotValid("Pick what kind of document this is.");
  const pdf = isPdf(file);
  let tokens: string[];
  if (pdf) {
    try {
      tokens = (await pdfFields(file)).text;
    } catch {
      throw new NotValid("That PDF could not be read. It may be damaged or protected.");
    }
    if (!tokens.length) throw new NotValid("That PDF has no text fields to fill. It needs to be a fillable form.");
  } else {
    try {
      file = nameUnderscores(file).buffer;
      tokens = blanksOf(forRows(file));
    } catch {
      throw new NotValid("That file could not be read as a Word (.docx) file or a PDF form.");
    }
    const repeated = repeatedRows(file);
    const oddRow = repeated.kinds.find((k) => !ROW_KINDS.includes(k));
    if (oddRow) throw new NotValid(`"${oddRow}" is not a list Scribe can repeat. A repeated row can be: ${ROW_KINDS.join(", ")}.`);
    if (repeated.nested) throw new NotValid("A repeated row has to be a row of a plain table, not of a table inside another table.");
    const unknown = clausesIn(file).filter((c) => !(PLAN_KINDS as readonly string[]).includes(c));
    if (unknown.length)
      throw new NotValid(`"${unknown[0]}" is not a kind of plan item. An optional block can be: ${PLAN_KINDS.join(", ")}.`);
    try {
      fillDocx(file, {}, []);
    } catch {
      throw new NotValid("An optional block in that file is opened and not closed, or closed and not opened.");
    }
    if (!tokens.length && !repeated.kinds.length)
      throw new NotValid(
        "No blanks were found in that file. Write each blank in square brackets, like [Patient Name], or as a line of underscores.",
      );
  }
  const id = await insertTemplate(q, {
    orgId: user.orgId,
    name: name.trim(),
    kind,
    fileType: pdf ? "pdf" : "docx",
    file,
    map: map ?? (pdf ? standardPdfMap(tokens) : standardMap(tokens)),
    createdBy: user.id,
  });
  await audit(q, user, "upload_template", { kind: "template", id }, `${name.trim()} (${pdf ? "PDF form" : "Word"})`);
  return id;
}

/**
 * The one insert into `form_templates`. An admin's upload goes through `addTemplate`, which checks the file
 * first; setting up a new organisation with the default templates calls this directly.
 */
async function insertTemplate(
  q: Q,
  t: {
    orgId: number;
    name: string;
    kind: TemplateKind;
    fileType: "docx" | "pdf";
    file: Buffer;
    map: Record<string, string>;
    createdBy: number | null;
  },
): Promise<number> {
  return (
    await q(
      "INSERT INTO form_templates (org_id, name, kind, file_type, file_bytes, blank_map, created_by) VALUES ($1,$2,$3,$4,$5,($6::text)::jsonb,$7) RETURNING id",
      [t.orgId, t.name, t.kind, t.fileType, t.file, JSON.stringify(t.map), t.createdBy],
    )
  )[0].id;
}

/** Gives a new organisation the default templates, each with its standard blanks already mapped. */
export async function addDefaultTemplates(q: Q, orgId: number, createdBy: number | null): Promise<void> {
  for (const t of defaultTemplateFiles()) {
    await insertTemplate(q, {
      orgId,
      name: t.name,
      kind: t.kind,
      fileType: "docx",
      file: t.docx,
      map: standardMap(blanksOf(t.docx)),
      createdBy,
    });
  }
}

export async function getTemplate(q: Q, id: number): Promise<Row & { file: Buffer; tokens: string[]; untouched: string[] }> {
  const t = (await q("SELECT * FROM form_templates WHERE id = $1", [id]))[0];
  if (!t) throw new NotFound("That template was not found.");
  const file = Buffer.from(t.file_bytes);
  if (t.file_type === "pdf") {
    const f = await pdfFields(file);
    return { ...t, file, tokens: f.text, untouched: f.other };
  }
  return { ...t, file, tokens: blanksOf(forRows(file)), untouched: [] };
}

export async function mapTemplate(
  q: Q,
  user: User,
  id: number,
  map: Record<string, string>,
  names: Record<string, string> = {},
): Promise<void> {
  if (user.role !== "admin") throw new Refused("Only an admin can change templates.");
  const t = await getTemplate(q, id);
  const clean: Record<string, string> = {};
  for (const token of t.tokens) {
    const field = map[token];
    if (!field) continue; // left for a person to fill by hand on each document
    if (!FIELDS[field]) throw new NotValid(`"${field}" is not a field.`);
    clean[token] = field;
  }
  const called: Record<string, string> = {};
  for (const token of t.tokens) {
    const name = (names[token] ?? "").trim();
    if (name.length > 80) throw new NotValid("A blank's name can be up to 80 characters.");
    if (name && name !== token.slice(1, -1)) called[token] = name;
  }
  await q("UPDATE form_templates SET blank_map = ($1::text)::jsonb, blank_names = ($2::text)::jsonb WHERE id = $3", [
    JSON.stringify(clean),
    JSON.stringify(called),
    id,
  ]);
  await audit(
    q,
    user,
    "map_template",
    { kind: "template", id },
    undefined,
    changed({ blank_map: t.blank_map, blank_names: t.blank_names }, { blank_map: clean, blank_names: called }, [
      "blank_map",
      "blank_names",
    ]),
  );
}

// ── Documents ───────────────────────────────────────────────────────────────────────────────────

export async function loadContext(q: Q, noteId: number, recipientId?: number): Promise<Context> {
  const full = await getNote(q, noteId);
  const visit = (await q("SELECT *, visit_date::text AS visit_date FROM visits WHERE id = $1", [full.note.visit_id]))[0];
  const patient = (await q("SELECT *, date_of_birth::text AS date_of_birth FROM patients WHERE id = $1", [visit.patient_id]))[0];
  const clinician = (await q("SELECT id, name, credentials FROM users WHERE id = $1", [full.note.signed_by ?? visit.clinician_id]))[0];
  const org = (await q("SELECT * FROM orgs WHERE id = current_org_id()"))[0];
  return { org, patient, visit, clinician, full, ...(recipientId ? { recipient: await getRecipient(q, recipientId) } : {}) };
}

/** A new draft document from the current signed note. A blank with no mapped field starts empty, for a person to fill. */
export async function createDocument(q: Q, user: User, ctx: Context, templateId: number): Promise<number> {
  if (ctx.full.note.status !== "signed") throw new Refused("A document can only be made from the current signed note.", 409);
  requireIntact(ctx.full);
  const t = await getTemplate(q, templateId);
  const doc = (
    await q(
      "INSERT INTO documents (org_id, note_id, note_version, template_id, kind, title, created_by, recipient_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
      [user.orgId, ctx.full.note.id, ctx.full.note.version, t.id, t.kind, t.name, user.id, ctx.recipient?.id ?? null],
    )
  )[0];
  // Filling again replaces the earlier draft. An approved one stays in force until this one is approved.
  await q("UPDATE documents SET status = 'replaced' WHERE note_id = $1 AND template_id = $2 AND status = 'draft' AND id <> $3", [
    ctx.full.note.id,
    t.id,
    doc.id,
  ]);
  const parts = await partsOf(q, ctx.full.note.id);
  const tokens = t.file_type === "pdf" ? t.tokens : blanksOf(forNote(t.file, parts));
  for (const token of tokens) {
    const key: string | undefined = t.blank_map[token];
    const row = rowValue(token, parts);
    const f = row ?? (key && FIELDS[key] ? FIELDS[key].fill(ctx) : { value: null, source: "record" as const, ref: "", words: null });
    await q(
      "INSERT INTO document_fields (org_id, document_id, token, label, field, value, source, source_ref, source_words) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        user.orgId,
        doc.id,
        token,
        row?.label ?? t.blank_names[token] ?? (key && FIELDS[key] ? FIELDS[key].label : token.slice(1, -1)),
        key ?? null,
        f.value,
        f.source,
        f.ref || null,
        f.words ?? null,
      ],
    );
  }
  await audit(q, user, "create_document", { kind: "document", id: doc.id }, t.name);
  return doc.id;
}

export type FullDocument = {
  doc: Row;
  fields: Row[];
  check: Check;
  text: string;
  file: Buffer;
  fileType: "docx" | "pdf";
  untouched: string[];
  /** Things a person should look at before approving, said plainly. Never hidden, never a reason to cut a value. */
  warnings: string[];
  current: boolean;
};

const docFingerprint = (doc: Row, fields: Row[]): string =>
  fingerprint({
    note: doc.note_id,
    version: doc.note_version,
    template: doc.template_id,
    fields: fields.map((f) => [f.token, f.value, f.source]).sort(),
  });

export async function getDocument(q: Q, id: number): Promise<FullDocument> {
  const doc = (
    await q(
      `SELECT d.*, d.approved_at::text AS approved_at, a.name AS approved_by_name, d.second_approved_at::text AS second_approved_at,
        (SELECT name FROM users WHERE id = d.second_approved_by) AS second_approved_by_name, n.status AS note_status, n.visit_id
    FROM documents d JOIN notes n ON n.id = d.note_id LEFT JOIN users a ON a.id = d.approved_by WHERE d.id = $1`,
      [id],
    )
  )[0];
  if (!doc) throw new NotFound("That document was not found.");
  const fields = await q(
    "SELECT f.*, u.name AS edited_by_name FROM document_fields f LEFT JOIN users u ON u.id = f.edited_by WHERE f.document_id = $1 ORDER BY f.id",
    [id],
  );
  const t = await getTemplate(q, doc.template_id);
  const values: Record<string, string> = {};
  for (const f of fields) if (f.value != null && String(f.value).trim() !== "") values[f.token] = f.value;
  const check = checkFilled(
    fields.map((f): FilledField => ({
      token: f.token,
      label: f.label,
      value: f.value,
      from: f.source,
      quote: f.source_words,
      field: f.field,
    })),
  );
  const current = doc.note_status === "signed" && doc.status !== "out_of_date" && doc.status !== "replaced";
  if (t.file_type === "pdf") {
    // A PDF form's preview is its fields in the form's order: the page itself is seen in the downloaded file.
    const text = t.tokens.map((name) => `${name}: ${values[name] ?? "(empty)"}`).join("\n");
    const filledPdf = await fillPdf(t.file, values);
    const warnings = filledPdf.tooLong.map(
      (x) =>
        `"${x.field}" holds ${x.length} characters and the form says that field allows ${x.allowed}. The whole value was written. Open the PDF and check that it fits on the page.`,
    );
    return {
      doc,
      fields,
      check,
      file: filledPdf.file,
      fileType: "pdf",
      untouched: t.untouched,
      warnings,
      text,
      current,
    };
  }
  const filled = fillDocx(forNote(t.file, await partsOf(q, doc.note_id)), values);
  return {
    doc,
    fields,
    check,
    file: filled.buffer,
    fileType: "docx",
    untouched: [],
    warnings: [],
    text: wordText(filled.buffer, "stored"),
    current,
  };
}

export async function editField(q: Q, user: User, fieldId: number, value: string): Promise<number> {
  const f = (await q("SELECT f.*, d.status FROM document_fields f JOIN documents d ON d.id = f.document_id WHERE f.id = $1", [fieldId]))[0];
  if (!f) throw new NotFound("That blank was not found.");
  if (f.status === "replaced") throw new Refused("This document was replaced by a newer one and cannot be changed.", 409);
  if (f.status !== "draft") throw new Refused("An approved document cannot be changed.", 409);
  await q("UPDATE document_fields SET value = $1, source = 'clinician', edited_by = $2, edited_at = now() WHERE id = $3", [
    value.trim() || null,
    user.id,
    fieldId,
  ]);
  await audit(
    q,
    user,
    "edit_document",
    { kind: "document", id: f.document_id },
    `blank ${f.token} typed by hand`,
    changed(f, { value: value.trim() || null, source: "clinician" }, ["value", "source"]),
  );
  return f.document_id;
}

/** THE CLINICIAN'S YES ON A DOCUMENT. Refused with a blank still empty, a value with no source, or a note that is no longer current. */
export async function approveDocument(q: Q, user: User, id: number, saidYes: boolean): Promise<void> {
  requireApproval("approve_document", user.role, saidYes);
  const d = await getDocument(q, id);
  if (d.doc.status === "replaced") throw new Refused("This document was replaced by a newer one. Open the newer one.", 409);
  if (d.doc.status === "approved") throw new Refused("This document is already approved.", 409);
  if (!d.current)
    throw new Refused("The note was corrected after this document was made. Make the document again from the current signed note.", 409);
  if (!d.check.readyToApprove) throw new Refused(d.check.headline, 409);
  requireIntact(await getNote(q, d.doc.note_id));
  const rule: string[] = (await q("SELECT second_approval_kinds FROM orgs WHERE id = current_org_id()"))[0].second_approval_kinds;
  const needsSecond = rule.includes(d.doc.kind);
  await q(
    "UPDATE documents SET status = 'approved', approved_by = $1, approved_at = now(), approved_hash = $2, needs_second = $3 WHERE id = $4",
    [user.id, docFingerprint(d.doc, d.fields), needsSecond, id],
  );
  if (!needsSecond) await takeOver(q, d.doc, id);
  await audit(q, user, "approve_document", { kind: "document", id }, d.doc.title, [
    { field: "status", before: "draft", after: "approved" },
  ]);
}

/** The document approved before this one, if any, is no longer the one in force. */
async function takeOver(q: Q, doc: Row, id: number): Promise<void> {
  await q("UPDATE documents SET status = 'replaced' WHERE note_id = $1 AND template_id = $2 AND status = 'approved' AND id <> $3", [
    doc.note_id,
    doc.template_id,
    id,
  ]);
}

/** THE SECOND CLINICIAN'S YES, for kinds the organisation asks two for. Never the same person; what they confirm must be what was approved. */
export async function secondApproveDocument(q: Q, user: User, id: number, saidYes: boolean): Promise<void> {
  requireApproval("second_approve_document", user.role, saidYes);
  const d = await getDocument(q, id);
  if (d.doc.status !== "approved" || !d.doc.needs_second || d.doc.second_approved_by)
    throw new Refused("This document is not waiting for a second clinician.", 409);
  if (d.doc.approved_by === user.id) throw new Refused("A second clinician has to approve this. You already approved it.", 409);
  if (!d.current) throw new Refused("The note was corrected after this document was approved. It cannot be approved again.", 409);
  if (docFingerprint(d.doc, d.fields) !== d.doc.approved_hash)
    throw new Refused("This document no longer matches what the first clinician approved.", 409);
  requireIntact(await getNote(q, d.doc.note_id));
  await q("UPDATE documents SET second_approved_by = $1, second_approved_at = now() WHERE id = $2", [user.id, id]);
  await takeOver(q, d.doc, id);
  await audit(q, user, "second_approve_document", { kind: "document", id }, d.doc.title, [
    { field: "second_approved_by", before: null, after: user.id },
  ]);
}

/** The Word file of an approved document. What is handed over is checked to be exactly what was approved. */
export async function exportDocument(q: Q, user: User, id: number): Promise<{ fileName: string; file: Buffer; fileType: "docx" | "pdf" }> {
  requireApproval("export_document", user.role, true);
  const d = await getDocument(q, id);
  if (d.doc.status === "replaced") throw new Refused("This document was replaced by a newer one. Open the newer one.", 409);
  if (d.doc.status !== "approved")
    throw new Refused(
      d.doc.status === "out_of_date"
        ? "This document is out of date and cannot be exported."
        : "A clinician has not approved this document yet.",
      409,
    );
  if (d.doc.needs_second && !d.doc.second_approved_by)
    throw new Refused("A second clinician has to approve this document before it can be downloaded.", 409);
  if (!d.current) throw new Refused("The note was corrected after this document was approved. It cannot be exported.", 409);
  requireIntact(await getNote(q, d.doc.note_id));
  if (docFingerprint(d.doc, d.fields) !== d.doc.approved_hash)
    throw new Refused("This document no longer matches what was approved. It cannot be exported.", 409);
  await audit(q, user, "export_document", { kind: "document", id }, d.doc.title);
  return {
    fileName: `${String(d.doc.title)
      .replace(/[^A-Za-z0-9]+/g, "-")
      .toLowerCase()}-${id}.${d.fileType}`,
    file: d.file,
    fileType: d.fileType,
  };
}

const defaultTemplateFiles = (): Array<{ name: string; kind: TemplateKind; docx: Buffer }> =>
  DEFAULT_TEMPLATES.map((t) => ({ name: t.name, kind: t.kind, docx: makeDocx(t.paras) }));

/**
 * Fill, in one step, every document the signed note calls for that has a template and is not already made
 * from this version of the note. Each one is still a draft that a clinician must approve.
 */
export async function createCalledFor(
  q: Q,
  user: User,
  ctx: Context,
): Promise<{ made: Array<{ id: number; title: string }>; noTemplate: string[] }> {
  const made: Array<{ id: number; title: string }> = [];
  const noTemplate: string[] = [];
  for (const want of documentsCalledFor(ctx.full)) {
    const t = (await q("SELECT id, name FROM form_templates WHERE kind = $1 ORDER BY id LIMIT 1", [want.kind]))[0];
    if (!t) {
      noTemplate.push(TEMPLATE_KIND_LABEL[want.kind]);
      continue;
    }
    if (
      (
        await q("SELECT 1 FROM documents WHERE note_id = $1 AND template_id = $2 AND status NOT IN ('out_of_date', 'replaced')", [
          ctx.full.note.id,
          t.id,
        ])
      ).length
    )
      continue;
    made.push({ id: await createDocument(q, user, ctx, t.id), title: t.name });
  }
  return { made, noTemplate };
}
