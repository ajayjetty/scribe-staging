/**
 * TYPED RECORDS: ONE CONTRACT PER KIND.
 *
 * Each kind of record is one definition that names its table and its fields with their types. The
 * input check for a form or for a model's draft is generated from it, and a test fails if a contract
 * and its table in the database differ. A value that was not stated is stored as empty (NULL), never
 * guessed. (The pattern is the OpenJetty engine's server/entities/: this is a small version of it.)
 */
import { z } from "zod";

type FieldType =
  | { type: "text"; max: number }
  | { type: "integer" }
  | { type: "number" }
  | { type: "date" }
  | { type: "choice"; of: readonly [string, ...string[]] };

/** `addedLater`: a field a signature counts only when it holds a value, so notes signed before it existed still verify. */
export type Field = FieldType & { column: string; label: string; required?: true; addedLater?: true };
export type Kind = { table: string; label: string; fields: Record<string, Field> };

const text = (column: string, label: string, max = 500, required?: true): Field => ({
  type: "text",
  max,
  column,
  label,
  ...(required ? { required } : {}),
});
const choice = <V extends readonly [string, ...string[]]>(column: string, label: string, of: V, required?: true): Field => ({
  type: "choice",
  of,
  column,
  label,
  ...(required ? { required } : {}),
});

const SEXES = ["female", "male", "other", "not_stated"] as const;
export const VISIT_TYPES = ["office", "telehealth", "follow_up", "annual", "urgent", "other"] as const;
export const NOTE_FORMATS = [
  "soap",
  "hp",
  "dap",
  "progress",
  "primary_care",
  "behavioral_health",
  "orthopedics",
  "pediatrics",
  "physical_therapy",
] as const;
export const DOSE_UNITS = ["mg", "mcg", "g", "ml", "units", "tablet", "puff", "drop"] as const;
export const ROUTES = ["oral", "topical", "inhaled", "injection", "other"] as const;
export const VITAL_KINDS = [
  "blood_pressure",
  "heart_rate",
  "temperature",
  "respiratory_rate",
  "oxygen_saturation",
  "weight",
  "height",
] as const;
export const VITAL_UNITS = ["mmHg", "bpm", "F", "C", "breaths_per_min", "percent", "lb", "kg", "in", "cm"] as const;
export const PLAN_KINDS = ["referral", "prior_authorization", "follow_up", "test", "medication_change", "instruction", "other"] as const;
const RECIPIENT_KINDS = ["specialist", "payer", "facility", "other"] as const;
const SOURCES = ["transcript", "record", "clinician", "untraced"] as const;
export type Source = (typeof SOURCES)[number];

export const KINDS = {
  patient: {
    table: "patients",
    label: "Patient",
    fields: {
      recordNumber: text("record_number", "Record number", 40, true),
      givenName: text("given_name", "Given name", 100, true),
      familyName: text("family_name", "Family name", 100, true),
      dateOfBirth: { type: "date", column: "date_of_birth", label: "Date of birth" },
      sex: choice("sex", "Sex", SEXES),
      phone: text("phone", "Phone", 40),
      insurerName: text("insurer_name", "Insurer", 200),
      memberId: text("member_id", "Member id", 80),
    },
  },
  visit: {
    table: "visits",
    label: "Visit",
    fields: {
      patientId: { type: "integer", column: "patient_id", label: "Patient", required: true },
      clinicianId: { type: "integer", column: "clinician_id", label: "Clinician", required: true },
      visitDate: { type: "date", column: "visit_date", label: "Visit date", required: true },
      visitType: choice("visit_type", "Visit type", VISIT_TYPES, true),
      reason: text("reason", "Reason for visit", 500),
      transcript: text("transcript", "Transcript", 400_000, true),
    },
  },
  recipient: {
    table: "recipients",
    label: "Recipient",
    fields: {
      kind: choice("kind", "Kind", RECIPIENT_KINDS, true),
      name: text("name", "Name", 200, true),
      specialty: text("specialty", "Specialty", 200),
      address: text("address", "Address", 400),
      phone: text("phone", "Phone", 40),
      fax: text("fax", "Fax", 40),
    },
  },
  medication: {
    table: "medications",
    label: "Medication",
    fields: {
      name: text("name", "Name", 200, true),
      doseValue: { type: "number", column: "dose_value", label: "Current dose" },
      doseUnit: choice("dose_unit", "Current dose unit", DOSE_UNITS),
      newDoseValue: { type: "number", column: "new_dose_value", label: "New dose", addedLater: true },
      newDoseUnit: { ...choice("new_dose_unit", "New dose unit", DOSE_UNITS), addedLater: true },
      route: choice("route", "Route", ROUTES),
      frequency: text("frequency", "How often", 200),
    },
  },
  vital: {
    table: "vitals",
    label: "Vital sign",
    fields: {
      kind: choice("kind", "Kind", VITAL_KINDS, true),
      value: { type: "number", column: "value", label: "Value", required: true },
      value2: { type: "number", column: "value2", label: "Second value" },
      unit: choice("unit", "Unit", VITAL_UNITS, true),
    },
  },
  problem: {
    table: "problems",
    label: "Problem",
    fields: { description: text("description", "Description", 500, true) },
  },
  planItem: {
    table: "plan_items",
    label: "Plan item",
    fields: {
      kind: choice("kind", "Kind", PLAN_KINDS, true),
      description: text("description", "Description", 1000, true),
      target: text("target", "For whom or what", 300),
    },
  },
} satisfies Record<string, Kind>;

export type KindName = keyof typeof KINDS;

/** The Postgres column type each field type must have. Checked against the live schema by a test. */
export const COLUMN_TYPE: Record<Field["type"], string[]> = {
  text: ["text"],
  integer: ["integer"],
  number: ["numeric"],
  date: ["date"],
  choice: ["text"],
};

const isIsoDay = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function schemaOf(f: Field): z.ZodTypeAny {
  switch (f.type) {
    case "text":
      return z.string().trim().min(1).max(f.max);
    case "integer":
      return z.coerce.number().int();
    case "number":
      return z.coerce.number().finite();
    case "date":
      return z.string().refine(isIsoDay, "A date is written YYYY-MM-DD.");
    case "choice":
      return z.enum(f.of as [string, ...string[]]);
  }
}

/** Asked for something that is not there, or is not this organisation's to see. Said the same way in both cases. */
export class NotFound extends Error {
  status = 404;
}

export class NotValid extends Error {
  status = 400;
}

/**
 * Check a set of values against a kind's contract and return them keyed by column, ready to store.
 * An empty or missing value for a field that is not required becomes NULL: "not stated".
 */
export function parseKind(kind: KindName, input: Record<string, unknown>): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [name, f] of Object.entries(KINDS[kind].fields) as Array<[string, Field]>) {
    const raw = input[name];
    const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");
    if (empty) {
      if (f.required) throw new NotValid(`${f.label} is needed.`);
      out[f.column] = null;
      continue;
    }
    const r = schemaOf(f).safeParse(raw);
    if (!r.success)
      throw new NotValid(
        `${f.label}: ${f.type === "choice" ? `must be one of ${f.of.join(", ")}` : f.type === "date" ? "a date is written YYYY-MM-DD" : "that value does not fit"}.`,
      );
    out[f.column] = r.data as string | number;
  }
  return out;
}

/** An INSERT for a parsed record, with the extra columns the caller adds (org_id, note_id, source). */
export function insertSql(table: string, cols: Record<string, unknown>): { text: string; params: unknown[] } {
  const names = Object.keys(cols);
  return {
    text: `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    params: names.map((n) => cols[n]),
  };
}

// ── Note formats: the sections of each, and the part each section plays ─────────────────────────────

export type NoteFormat = (typeof NOTE_FORMATS)[number];
/** The part a section plays, whatever the format calls it. Documents are filled by part. */
export type Part = "history" | "exam" | "assessment" | "plan";

export const PARTS = ["history", "exam", "assessment", "plan"] as const;
export type FormatDef = { label: string; sections: Array<{ key: string; label: string; part: Part }> };
/** A built-in format by its key, or a definition (an organisation's own format). */
export type FormatRef = NoteFormat | FormatDef;

export const FORMATS: Record<NoteFormat, FormatDef> = {
  soap: {
    label: "SOAP",
    sections: [
      { key: "subjective", label: "Subjective", part: "history" },
      { key: "objective", label: "Objective", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan", part: "plan" },
    ],
  },
  hp: {
    label: "History and Physical",
    sections: [
      { key: "chief_complaint", label: "Chief complaint", part: "history" },
      { key: "history_of_present_illness", label: "History of present illness", part: "history" },
      { key: "past_history", label: "Past medical, family and social history", part: "history" },
      { key: "physical_exam", label: "Physical exam", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan", part: "plan" },
    ],
  },
  dap: {
    label: "DAP",
    sections: [
      { key: "data", label: "Data", part: "history" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan", part: "plan" },
    ],
  },
  progress: {
    label: "Progress note",
    sections: [
      { key: "interval_history", label: "Interval history", part: "history" },
      { key: "exam", label: "Exam", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan", part: "plan" },
    ],
  },
  primary_care: {
    label: "Primary care visit",
    sections: [
      { key: "reason_for_visit", label: "Reason for visit and history", part: "history" },
      { key: "exam_and_results", label: "Exam, vitals and results", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan and follow up", part: "plan" },
    ],
  },
  behavioral_health: {
    label: "Behavioural health session",
    sections: [
      { key: "session_content", label: "What the client reported", part: "history" },
      { key: "observations", label: "Clinician's observations", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan and next session", part: "plan" },
    ],
  },
  orthopedics: {
    label: "Orthopedic visit",
    sections: [
      { key: "injury_history", label: "History of the injury or complaint", part: "history" },
      { key: "musculoskeletal_exam", label: "Musculoskeletal exam and imaging", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan", part: "plan" },
    ],
  },
  pediatrics: {
    label: "Pediatric visit",
    sections: [
      { key: "history_from_family", label: "History from the child and family", part: "history" },
      { key: "exam_and_growth", label: "Exam and growth", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan", label: "Plan and guidance given", part: "plan" },
    ],
  },
  physical_therapy: {
    label: "Physical therapy visit",
    sections: [
      { key: "patient_report", label: "Patient report", part: "history" },
      { key: "measures_and_treatment", label: "Measures and treatment today", part: "exam" },
      { key: "assessment", label: "Assessment", part: "assessment" },
      { key: "plan_of_care", label: "Plan of care", part: "plan" },
    ],
  },
};

export const defOf = (f: FormatRef | string): FormatDef => (typeof f === "string" ? FORMATS[f as NoteFormat] : f);
/** The format of a stored note: its own copy of a custom definition, or the built-in one its key names. */
export const formatOf = (note: Record<string, any>): FormatDef =>
  (note.format_def as FormatDef | null) ?? FORMATS[note.format as NoteFormat];

export const sectionOf = (format: FormatRef | string, key: string) => defOf(format)?.sections.find((s) => s.key === key);
/** The first section of a format that plays a part; a format with no exam section keeps exam lines with the history. */
export function sectionForPart(format: FormatRef | string, part: Part): string {
  const s = defOf(format).sections;
  return (s.find((x) => x.part === part) ?? s.find((x) => x.part === "history") ?? s[0]).key;
}

/**
 * Check a format an admin typed: one section per line, written "Section name | part". A format needs a name,
 * two to twelve sections, and at least one history, one assessment and one plan section, because the
 * paperwork and the code suggestions are filled by part.
 */
export function parseFormat(label: string, lines: string): FormatDef {
  const name = label.trim();
  if (!name || name.length > 80) throw new NotValid("Give the format a name of up to 80 characters.");
  const sections: FormatDef["sections"] = [];
  for (const raw of lines
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)) {
    const [sectionLabel, partRaw] = raw.split("|").map((x) => x.trim());
    const part = (partRaw ?? "").toLowerCase() as Part;
    if (!sectionLabel || !PARTS.includes(part))
      throw new NotValid(`"${raw}" is not written as "Section name | part". The part is one of: ${PARTS.join(", ")}.`);
    let key =
      sectionLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 40) || "section";
    while (sections.some((x) => x.key === key)) key += "_2";
    if (sectionLabel.length > 80) throw new NotValid(`"${sectionLabel}" is longer than 80 characters. Use a shorter section name.`);
    sections.push({ key, label: sectionLabel, part });
  }
  if (sections.length < 2 || sections.length > 12) throw new NotValid("A format has between two and twelve sections.");
  for (const need of ["history", "assessment", "plan"] as const)
    if (!sections.some((x) => x.part === need)) throw new NotValid(`A format needs at least one ${need} section.`);
  return { label: name, sections };
}
