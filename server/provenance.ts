/**
 * WHERE THE WORDS CAME FROM. The model hands back each line with the exact words it took it from.
 * Code, not the model, decides whether those words are really there: they are looked for in the
 * source text, and their position is kept. Words that cannot be found make the line "untraced".
 */
export type Span = { start: number; end: number };

/** Lower case, with every run of white space and every curly quote made plain, keeping a map back to the original positions. */
function normal(text: string): { text: string; at: number[] } {
  let out = "";
  const at: number[] = [];
  let space = false;
  for (let i = 0; i < text.length; i++) {
    let c = text[i];
    if (/\s/.test(c)) {
      space = out.length > 0;
      continue;
    }
    if (space) {
      out += " ";
      at.push(i - 1);
      space = false;
    }
    if (c === "‘" || c === "’") c = "'";
    if (c === "“" || c === "”") c = '"';
    out += c.toLowerCase();
    at.push(i);
  }
  return { text: out, at };
}

/** The place `quote` stands in `source`, or null. Exact first; then ignoring case, line breaks and quote marks. Never a fuzzy match. */
export function locate(quote: string | null | undefined, source: string): Span | null {
  const q = (quote ?? "").trim();
  if (q.length < 3) return null;
  const exact = source.indexOf(q);
  if (exact >= 0) return { start: exact, end: exact + q.length };
  const s = normal(source),
    n = normal(q);
  if (!n.text) return null;
  const i = s.text.indexOf(n.text);
  if (i < 0) return null;
  return { start: s.at[i], end: s.at[i + n.text.length - 1] + 1 };
}

/**
 * WHAT THE NOTE LEFT OUT. The clinician's own statements in the transcript that no line or fact of the
 * note points at. Shown to the clinician before signing as a list to glance over, never added to the note.
 *
 * Who the clinician is comes from `clinicianLabel`: a stored choice a person made. Code only compares a
 * line's label with it. Without that choice nothing is listed. A sentence is a run of text up to its
 * closing mark; one that closes with a question mark, or has fewer than four words, is skipped. Those are
 * rules about punctuation and length, not about what the words say.
 */
export function unusedClinicianSentences(
  transcript: string,
  used: Span[],
  clinicianLabel: string | null | undefined,
): Array<Span & { text: string }> {
  const out: Array<Span & { text: string }> = [];
  if (!clinicianLabel) return out;
  const prefix = `${clinicianLabel}:`;
  let at = 0;
  for (const line of transcript.split("\n")) {
    if (line.startsWith(prefix)) {
      const body = line.slice(prefix.length);
      for (const m of body.matchAll(/[^.!?]+[.!?]+|[^.!?]+$/g)) {
        const text = m[0].trim();
        if (text.endsWith("?") || text.split(/\s+/).length < 4) continue;
        const start = at + prefix.length + m.index! + (m[0].length - m[0].trimStart().length);
        const end = start + text.length;
        if (!used.some((u) => u.start < end && u.end > start)) out.push({ start, end, text });
      }
    }
    at += line.length + 1;
  }
  return out;
}
