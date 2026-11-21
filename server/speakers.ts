/**
 * WHO IS SPEAKING. A transcriber that separates voices labels them "Speaker 1", "Speaker 2". Before the
 * note is drafted, the clinician says who each one is, and every line's label is rewritten. The words
 * themselves are never touched. Pure.
 */
import type { Mark } from "./transcribe/captions";

const LABEL = /^([^:\n]{1,40}):\s?/;

/** The speaker labels a transcript uses, in order of first appearance, with how many lines each has. */
export function speakersOf(transcript: string): Array<{ label: string; lines: number }> {
  const seen = new Map<string, number>();
  for (const line of transcript.split("\n")) {
    const m = line.match(LABEL);
    if (m) seen.set(m[1].trim(), (seen.get(m[1].trim()) ?? 0) + 1);
  }
  return [...seen].map(([label, lines]) => ({ label, lines }));
}

/** Rewrite the labels by a map of old name to new name. Returns the text, how many lines changed, and a way to move time marks to their new places. */
export function renameSpeakers(
  transcript: string,
  names: Record<string, string>,
): { text: string; lines: number; moved: (marks: Mark[]) => Mark[] } {
  let lines = 0;
  const shifts: Array<{ from: number; by: number }> = [];
  let at = 0;
  const out = transcript.split("\n").map((line) => {
    const m = line.match(LABEL);
    const next = m ? (names[m[1].trim()] ?? "").trim().replace(/[:\n]/g, "").slice(0, 40) : "";
    let result = line;
    if (m && next && next !== m[1].trim()) {
      result = `${next}: ${line.slice(m[0].length)}`;
      lines++;
      shifts.push({ from: at + m[0].length, by: result.length - line.length });
    }
    at += line.length + 1;
    return result;
  });
  const moved = (marks: Mark[]): Mark[] =>
    marks.map((k) => ({ ...k, at: k.at + shifts.filter((s) => s.from <= k.at).reduce((n, s) => n + s.by, 0) }));
  return { text: out.join("\n"), lines, moved };
}
