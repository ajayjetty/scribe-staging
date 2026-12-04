/**
 * THE STAND-IN. Not a model. It lets the app, the demo and the tests run with no key and no network.
 *
 * It replays answers that were recorded for the made-up demo visits (server/demo/visits.ts), found by
 * an exact fingerprint of what it is asked. It does nothing else. It never reads the words of a
 * transcript or a note to decide anything: asked about text it has no recording for, it says so plainly
 * and drafts nothing. Reading words to decide meaning is a model's job, never code's.
 */
import { createHash } from "node:crypto";
import { DEMO_MEETINGS } from "../demo/meetings";
import { DEMO_VISITS } from "../demo/visits";
import { sectionForPart } from "../kinds";
import type { Model } from "./types";

/** The stand-in was asked about something it has no recording for. Shown to the person as it is. */
export class StandinCannot extends Error {
  status = 400;
  constructor(what: string) {
    super(
      `The stand-in is not a model. It can only replay what was recorded for the made-up demo visits, and it has nothing recorded for ${what}. Set a model in .env (MODEL_PROVIDER) to draft from your own text.`,
    );
  }
}

// The same text with its line breaks and spacing made uniform has the same fingerprint (a format rule, not a reading).
const fingerprint = (text: string): string => createHash("sha256").update(text.split(/\s+/).filter(Boolean).join(" ")).digest("hex");

const DRAFTS = new Map(Object.values(DEMO_VISITS).map((v) => [fingerprint(v.transcript), v.recorded]));
/** Recorded code picks, found by the exact assessment lines of the recorded draft they were made for. */
const CODES = new Map(
  Object.values(DEMO_VISITS).map((v) => [
    fingerprint(
      v.recorded.items
        .filter((i) => i.part === "assessment")
        .map((i) => i.text)
        .join("\n"),
    ),
    v.recordedCodes,
  ]),
);

const MEETINGS = new Map(Object.values(DEMO_MEETINGS).map((m) => [fingerprint(m.transcript), m.recorded]));

export function standinModel(): Model {
  return {
    name: "stand-in (not a model)",
    leavesServer: false,
    free: true,
    async draft(transcript, format) {
      const rec = DRAFTS.get(fingerprint(transcript));
      if (!rec) throw new StandinCannot("this transcript");
      return { ...rec, items: rec.items.map((i) => ({ section: sectionForPart(format, i.part), text: i.text, quote: i.quote })) };
    },
    // The note's own lines, unchanged: the stand-in cannot rewrite, and the document says so.
    async plain(noteLines) {
      return noteLines.map((l) => ({ text: l, quote: l }));
    },
    async codes(noteLines) {
      const picks = CODES.get(fingerprint(noteLines.join("\n")));
      if (!picks) throw new StandinCannot("this note's assessment");
      return picks;
    },
    // A recorded name becomes the id handed in for exactly that name: a lookup, not a reading.
    async meeting(transcript, people, patients) {
      const rec = MEETINGS.get(fingerprint(transcript));
      if (!rec) throw new StandinCannot("this meeting");
      const idOf = (list: { id: number; name: string }[], name: string | null) => list.find((x) => x.name === name)?.id ?? null;
      return rec.map((r) => ({
        kind: r.kind,
        text: r.text,
        assigneeId: idOf(people, r.assignee),
        patientId: idOf(patients, r.patient),
        field: r.field,
        newValue: r.newValue,
        quote: r.quote,
      }));
    },
  };
}
