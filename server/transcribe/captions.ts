/**
 * CAPTION FILES. A telehealth call's captions (.vtt or .srt) already hold who spoke and when. Reading one
 * gives a transcript with one line per caption and a time for each line. Pure: no model, no network.
 */
export type Mark = { at: number; seconds: number };
export type Timed = { text: string; marks: Mark[] };

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})\s*-->/;

export const isCaptionFile = (fileName: string): boolean => /\.(vtt|srt)$/i.test(fileName);

export function readCaptions(raw: string): Timed {
  const lines: string[] = [];
  const marks: Mark[] = [];
  let at = 0;
  for (const block of raw.replace(/\r/g, "").split(/\n{2,}/)) {
    const rows = block
      .split("\n")
      .map((r) => r.trim())
      .filter(Boolean);
    const t = rows.findIndex((r) => TIME.test(r));
    if (t < 0) continue; // the WEBVTT header, notes, styles
    const m = rows[t].match(TIME)!;
    const seconds = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    let said = rows.slice(t + 1).join(" ");
    // A speaker written the WebVTT way, <v Name>words, becomes "Name: words".
    const voice = said.match(/^<v(?:\.[^ >]*)?\s+([^>]+)>/);
    said = said.replace(/<[^>]+>/g, "").trim();
    if (!said) continue;
    const line = voice && !/^[^:]{1,40}:/.test(said) ? `${voice[1].trim()}: ${said}` : said;
    marks.push({ at, seconds });
    lines.push(line);
    at += line.length + 1;
  }
  if (!lines.length) throw new Error("That caption file has no captions in it.");
  return { text: lines.join("\n"), marks };
}

/** The time in the recording at which a place in the transcript was said, or null when no times are known. */
export function secondsAt(marks: Mark[] | null | undefined, place: number): number | null {
  if (!marks?.length) return null;
  let found: number | null = null;
  for (const m of marks) {
    if (m.at <= place) found = m.seconds;
    else break;
  }
  return found;
}

export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Where each timed segment of a transcriber's answer starts in the joined transcript. Segments that cannot be found in order are skipped. */
export function marksFromSegments(text: string, segments: Array<{ seconds: number; text: string }>): Mark[] {
  const marks: Mark[] = [];
  let from = 0;
  for (const s of segments) {
    const words = s.text.trim();
    if (!words) continue;
    const at = text.indexOf(words, from);
    if (at < 0) continue;
    marks.push({ at, seconds: s.seconds });
    from = at + words.length;
  }
  return marks;
}

/**
 * The organisation's own word list, applied to a transcript: wherever a listed word or phrase appears in any
 * letter case, it is written exactly as listed. Only whole words. Returns the text and how many places changed.
 */
export function applyVocabulary(text: string, vocabulary: string): { text: string; changed: number } {
  let changed = 0;
  for (const term of vocabulary
    .split("\n")
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
    text = text.replace(pattern, (found) => {
      if (found !== term) changed++;
      return term;
    });
  }
  return { text, changed };
}
