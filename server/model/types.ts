/** What a model is asked for, and the shape it must answer in. Every answer is checked by code before it is kept. */
import { z } from "zod";
import { DOSE_UNITS, PLAN_KINDS, ROUTES, VITAL_KINDS, VITAL_UNITS, type FormatRef } from "../kinds";

const quote = z.string().describe("The exact words copied from the transcript that this came from. Copy them character for character.");

export const draftSchema = z.object({
  items: z.array(
    z.object({
      section: z.string().describe("The key of one of the sections given."),
      text: z.string().describe("One short line of the note."),
      quote,
    }),
  ),
  medications: z.array(
    z.object({
      name: z.string(),
      doseValue: z.number().nullable(),
      doseUnit: z.enum(DOSE_UNITS).nullable(),
      newDoseValue: z.number().nullable().describe("Only when the clinician changes the dose: the new dose. Otherwise null."),
      newDoseUnit: z.enum(DOSE_UNITS).nullable().describe("The unit of the new dose; otherwise null."),
      newDoseQuote: z
        .string()
        .nullable()
        .describe("The exact words that state the new dose, copied character for character; otherwise null."),
      route: z.enum(ROUTES).nullable(),
      frequency: z.string().nullable(),
      quote,
    }),
  ),
  vitals: z.array(
    z.object({
      kind: z.enum(VITAL_KINDS),
      value: z.number(),
      value2: z.number().nullable().describe("The second number of a blood pressure; otherwise null."),
      unit: z.enum(VITAL_UNITS),
      quote,
    }),
  ),
  problems: z.array(z.object({ description: z.string(), quote })),
  planItems: z.array(
    z.object({
      kind: z.enum(PLAN_KINDS),
      description: z.string(),
      target: z.string().nullable().describe("The specialty referred to, or the service or drug that needs authorization; otherwise null."),
      quote,
    }),
  ),
});
type ModelDraft = z.infer<typeof draftSchema>;
type NewDose = "newDoseValue" | "newDoseUnit" | "newDoseQuote";
/** A model must answer the new-dose fields. A draft recorded before they existed simply does not have them. */
export type Draft = Omit<ModelDraft, "medications"> & {
  medications: Array<Omit<ModelDraft["medications"][number], NewDose> & Partial<Pick<ModelDraft["medications"][number], NewDose>>>;
};

export const plainSchema = z.object({
  lines: z.array(
    z.object({
      text: z.string().describe("One plain sentence for the patient."),
      quote: z.string().describe("The exact words of the signed note this sentence restates."),
    }),
  ),
});
export type PlainLine = z.infer<typeof plainSchema>["lines"][number];

export const codesSchema = z.object({
  picks: z.array(
    z.object({
      code: z.string().describe("A code from the list given, exactly as written."),
      quote: z.string().describe("The exact words of the signed note that support suggesting this code."),
    }),
  ),
});
export type CodePick = z.infer<typeof codesSchema>["picks"][number];

export const MEETING_FIELDS = ["phone", "insurer_name", "member_id"] as const;
export const meetingSchema = z.object({
  items: z.array(
    z.object({
      kind: z.enum(["task", "follow_up", "record_update"]),
      text: z.string().describe("One short line: what is to be done, checked or changed."),
      assigneeId: z.number().nullable().describe("The id of the person from the list who was asked to do it; otherwise null."),
      patientId: z.number().nullable().describe("The id of the patient from the list it is about; otherwise null."),
      field: z
        .enum(MEETING_FIELDS)
        .nullable()
        .describe("For a record update only: which field of the patient record changes; otherwise null."),
      newValue: z.string().nullable().describe("For a record update only: the new value, copied exactly as said; otherwise null."),
      quote,
    }),
  ),
});
export type MeetingItem = z.infer<typeof meetingSchema>["items"][number];
export type Named = { id: number; name: string };

export type CatalogCode = { code: string; description: string };

export type Style = {
  style: "bullets" | "prose";
  length: "brief" | "standard" | "detailed";
  /** The words are the clinician dictating the note, not a conversation: the speaker is the author. */
  dictation?: boolean;
};

export interface Model {
  /** Shown on screen and stored on the note: which model drafted it. */
  name: string;
  /** True when the transcript is sent to a service outside this server. */
  leavesServer: boolean;
  /** True for the stand-in only: it calls no service, so a call costs nothing. For a real model the cost comes from the tokens it reports and the prices the operator set. */
  free?: true;
  /** `style` changes only how lines are worded. It never loosens the rule that every line carries its source words. */
  draft(transcript: string, format: FormatRef, style?: Style): Promise<Draft>;
  /** A plain-language restating of signed note lines, for the patient's visit summary. */
  plain(noteLines: string[]): Promise<PlainLine[]>;
  /** Codes from the given list that the signed note may support. Suggestions only. */
  codes(noteLines: string[], catalog: CatalogCode[]): Promise<CodePick[]>;
  /** Tasks, follow-ups and patient record updates said in a call or meeting. Proposals for a person to accept or drop. */
  meeting(transcript: string, people: Named[], patients: Named[]): Promise<MeetingItem[]>;
}

/** The model declined the request. Never retried: asking again would only ask the same thing. */
export class ModelDeclined extends Error {
  status = 502;
  constructor() {
    super("The model declined this request. Nothing was drafted. You can write the note by hand, or try a different model.");
  }
}
/** The model did not answer in the time the operator allows (MODEL_TIMEOUT_SECONDS). Never retried: the wait was already long. */
export class ModelTimedOut extends Error {
  status = 504;
  constructor(seconds: number) {
    super(
      `The model did not answer within ${seconds} seconds. Nothing was drafted. Try again, or ask your administrator whether the model is running.`,
    );
  }
}
/** The answer was cut off, empty, or not in the expected shape. Tried once more, then said plainly. */
export class ModelUnreadable extends Error {
  status = 502;
  constructor(why = "The model's answer was cut off or could not be read") {
    super(`${why}. Nothing was drafted. Try again.`);
  }
}
