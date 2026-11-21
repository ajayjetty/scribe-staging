/**
 * THE STAND-IN. Not a model. It lets the app, the demo and the tests run with no key and no network.
 *
 *  - For a demo visit's transcript it replays that visit's recorded draft (server/demo/visits.ts).
 *  - For any other transcript it sorts the transcript's own sentences into sections by a few plain
 *    rules about who is speaking and which cue words a sentence holds. It never writes a sentence
 *    of its own: every line it returns is a sentence of the transcript, word for word.
 *
 * Its output is rough on purpose. It shows the flow; it does not replace a model.
 */
import { createHash } from "node:crypto";
import { DEMO_VISITS } from "../demo/visits";
import { sectionForPart, type FormatRef, type Part } from "../kinds";
import type { Draft, Model } from "./types";

const fingerprint = (text: string): string => createHash("sha256").update(text.replace(/\s+/g, " ").trim()).digest("hex");
const RECORDED = new Map(Object.values(DEMO_VISITS).map((v) => [fingerprint(v.transcript), v.recorded]));

const CLINICIAN = /^(clinician|doctor|dr\.?(\s+\w+)?|provider|nurse|physician|therapist)\s*:/i;
const PATIENT = /^(patient|pt|client|parent|mother|father)\s*:/i;
const EXAM =
  /\b(blood pressure|heart rate|pulse|temperature|oxygen|weight|lungs|exam|tender|swelling|swollen|test (came|is|was)|result)\b/i;
const ASSESS = /\b(my assessment|i think|this looks like|consistent with|most likely|i am concerned)\b/i;
const PLAN =
  /\b(i am going to|i will|i would like to|let us|we will|start|increase|decrease|stop taking|keep taking|keep using|refer|order|ordering|follow up|come back|see you|prior authorization|please)\b/i;

function sentences(line: string): string[] {
  return (line.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? []).map((s) => s.trim()).filter((s) => s.length > 2);
}

export function sortByRules(transcript: string, format: FormatRef): Draft {
  const draft: Draft = { items: [], medications: [], vitals: [], problems: [], planItems: [] };
  let speaker: "clinician" | "patient" | "unknown" = "unknown";
  for (const raw of transcript.split("\n")) {
    let line = raw.trim();
    if (!line) continue;
    if (CLINICIAN.test(line)) {
      speaker = "clinician";
      line = line.replace(CLINICIAN, "").trim();
    } else if (PATIENT.test(line)) {
      speaker = "patient";
      line = line.replace(PATIENT, "").trim();
    }
    for (const s of sentences(line)) {
      if (s.endsWith("?")) continue;
      let part: Part = "history";
      if (speaker === "clinician") {
        if (ASSESS.test(s)) part = "assessment";
        else if (PLAN.test(s)) part = "plan";
        else if (EXAM.test(s)) part = "exam";
        else continue; // greetings and small talk
      } else if (s.split(/\s+/).length < 3) continue; // "No." "Okay, thanks."
      draft.items.push({ section: sectionForPart(format, part), text: s, quote: s });
      if (part === "assessment") draft.problems.push({ description: s, quote: s });
      if (part === "plan") {
        const kind = /prior authorization/i.test(s)
          ? "prior_authorization"
          : /\brefer/i.test(s)
            ? "referral"
            : /follow up|come back|see you/i.test(s)
              ? "follow_up"
              : "other";
        draft.planItems.push({ kind, description: s, target: null, quote: s });
      }
      const bp = s.match(/blood pressure[^0-9]{0,20}(\d{2,3})\s*(?:over|\/)\s*(\d{2,3})/i);
      if (bp) draft.vitals.push({ kind: "blood_pressure", value: Number(bp[1]), value2: Number(bp[2]), unit: "mmHg", quote: bp[0] });
      const hr = s.match(/(?:heart rate|pulse)[^0-9]{0,12}(\d{2,3})/i);
      if (hr) draft.vitals.push({ kind: "heart_rate", value: Number(hr[1]), value2: null, unit: "bpm", quote: hr[0] });
    }
  }
  return draft;
}

const HEADING: Array<[RegExp, Part]> = [
  [/^(subjective|history|history of present illness|chief complaint|interval history)\b[.:,]?\s*/i, "history"],
  [/^(objective|exam|examination|physical exam|vitals)\b[.:,]?\s*/i, "exam"],
  [/^(assessment|impression)\b[.:,]?\s*/i, "assessment"],
  [/^(plan|plan of care)\b[.:,]?\s*/i, "plan"],
];

/**
 * A dictated note, sorted by the headings the clinician speaks ("Assessment. ..."). Every sentence is theirs and
 * is kept word for word; a sentence before any heading is filed as history. Not a model.
 */
export function sortDictation(transcript: string, format: FormatRef): Draft {
  const draft: Draft = { items: [], medications: [], vitals: [], problems: [], planItems: [] };
  let part: Part = "history";
  for (const raw of transcript.split("\n")) {
    for (let s of sentences(raw.replace(CLINICIAN, "").trim())) {
      const h = HEADING.find(([re]) => re.test(s));
      if (h) {
        part = h[1];
        s = s.replace(h[0], "").trim();
      }
      if (s.split(/\s+/).length < 2) continue;
      draft.items.push({ section: sectionForPart(format, part), text: s, quote: s });
      if (part === "assessment") draft.problems.push({ description: s, quote: s });
    }
  }
  return draft;
}

export function standinModel(): Model {
  return {
    name: "stand-in (not a model)",
    leavesServer: false,
    async draft(transcript, format, style) {
      if (style?.dictation) return sortDictation(transcript, format);
      const rec = RECORDED.get(fingerprint(transcript));
      if (!rec) return sortByRules(transcript, format);
      return { ...rec, items: rec.items.map((i) => ({ section: sectionForPart(format, i.part), text: i.text, quote: i.quote })) };
    },
    // The note's own lines, unchanged: the stand-in cannot rewrite, and says so on the document.
    async plain(noteLines) {
      return noteLines.map((l) => ({ text: l, quote: l }));
    },
    async codes(noteLines, catalog) {
      const picks: Array<{ code: string; quote: string }> = [];
      for (const c of catalog) {
        for (const line of noteLines) {
          const term = c.terms.find((t) => line.toLowerCase().includes(t));
          if (!term) continue;
          const at = line.toLowerCase().indexOf(term);
          picks.push({ code: c.code, quote: line.slice(at, at + term.length) });
          break;
        }
      }
      return picks;
    },
  };
}
