/**
 * Filling an organisation's own Word (.docx) template: find the blanks, replace only the blank text, keep everything else as the file had it. Also the one reader of a Word file's text.
 * Copied from the OpenJetty engine (MIT). See server/engine/README.md.
 */
import PizZip from "pizzip";
const DOC_PART = "word/document.xml";
function xmlForms(token: string): string[] {
  const three = token.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return Array.from(new Set([escapeXml(token), three, token]));
}
export function escapeXml(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
const NOISE =
  /<w:(?:proofErr|bookmarkStart|bookmarkEnd|lastRenderedPageBreak|noBreakHyphen)\b[^>]*\/?>(?:<\/w:(?:bookmarkStart|bookmarkEnd)>)?/g;
const PARAGRAPH = /<w:p\b(?:[^>]*[^/>])?>[\s\S]*?<\/w:p>/g;
const RUN = /<w:r\b(?:(?!<w:r\b)[\s\S])*?<\/w:r>/g;
function runParts(run: string): {
  open: string;
  rPr: string;
  body: string;
} | null {
  const m = /^(<w:r\b[^>]*>)((?:<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>|<w:rPr\/>)?)([\s\S]*)<\/w:r>$/.exec(run);
  return m ? { open: m[1], rPr: m[2], body: m[3] } : null;
}
const LAYOUT_MARK = /^<w:(?:tab|br|cr)\b[^>]*\/>/;
const TEXT_PART = /^<w:t(?:\s[^>]*)?>(?:(?!<\/w:t>)[\s\S])*<\/w:t>/;
function splitAtLayoutMarks(run: string): string {
  const parts = runParts(run);
  if (!parts) return run;
  const pieces: Array<{
    mark: boolean;
    xml: string;
  }> = [];
  let rest = parts.body;
  while (rest.length) {
    const mark = LAYOUT_MARK.exec(rest);
    const text = mark ? null : TEXT_PART.exec(rest);
    const hit = mark ?? text;
    if (!hit) return run;
    const last = pieces[pieces.length - 1];
    if (last && last.mark === !!mark && !!mark) last.xml += hit[0];
    else pieces.push({ mark: !!mark, xml: hit[0] });
    rest = rest.slice(hit[0].length);
  }
  if (pieces.length < 2) return run;
  return pieces.map((p) => `${parts.open}${parts.rPr}${p.xml}</w:r>`).join("");
}
function textRun(run: string): {
  open: string;
  rPr: string;
  text: string;
} | null {
  const parts = runParts(run);
  const t = parts ? /^<w:t(?:\s[^>]*)?>((?:(?!<\/w:t>)[\s\S])*)<\/w:t>$/.exec(parts.body) : null;
  return parts && t ? { open: parts.open, rPr: parts.rPr, text: t[1] } : null;
}
function joinRuns(para: string, all: boolean): string {
  const runs = para.match(RUN);
  if (!runs || runs.length < 2) return para;
  const pieces = para.split(RUN);
  const out: string[] = [pieces[0]];
  let held: {
    open: string;
    rPr: string;
    text: string;
    raw: string;
    joined: boolean;
  } | null = null;
  let pending = "";
  const flush = () => {
    if (held) out.push(held.joined ? `${held.open}${held.rPr}<w:t xml:space="preserve">${held.text}</w:t></w:r>` : held.raw);
    held = null;
  };
  runs.forEach((run, i) => {
    const t = textRun(run);
    if (held && t && (all || t.rPr === held.rPr)) {
      held.text += t.text;
      held.joined = true;
      pending = "";
    } else {
      flush();
      out.push(pending);
      pending = "";
      if (t) held = { ...t, raw: run, joined: false };
      else out.push(run);
    }
    const between = pieces[i + 1] ?? "";
    if (between.trim() || i === runs.length - 1) {
      flush();
      out.push(between);
    } else if (held) pending = between;
    else out.push(between);
  });
  flush();
  return out.join("");
}
function joinParagraph(para: string, all: boolean): string {
  return joinRuns(para.replace(NOISE, "").replace(RUN, splitAtLayoutMarks), all);
}
const textsOf = (para: string): string[] =>
  Array.from(para.matchAll(/<w:t(?:\s[^>]*)?>((?:(?!<\/w:t>)[\s\S])*)<\/w:t>/g)).map((m) => xmlToText(m[1]));
const splitToken = (para: string, tokens: string[]): boolean => {
  const texts = textsOf(para);
  const whole = texts.join("");
  return tokens.some((t) => whole.includes(t) && !texts.some((x) => x.includes(t)));
};
type TextPart = {
  at: number;
  open: string;
  innerAt: number;
  raw: string;
  units: Array<{
    raw: string;
    ch: string;
  }>;
  from: number;
};
const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unitsOf = (
  raw: string,
): Array<{
  raw: string;
  ch: string;
}> =>
  (raw.match(/&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);|[\s\S]/g) ?? []).map((u) => {
    if (u.length === 1) return { raw: u, ch: u };
    const n = /^&#x([0-9a-fA-F]+);$/.exec(u)?.[1];
    const d = /^&#(\d+);$/.exec(u)?.[1];
    return { raw: u, ch: ENTITY[u] ?? (n ? String.fromCodePoint(parseInt(n, 16)) : d ? String.fromCodePoint(Number(d)) : u) };
  });
function readParagraph(para: string): {
  text: string;
  parts: TextPart[];
} {
  const stops: Array<[number, number]> = Array.from(para.matchAll(/<w:tabs>[\s\S]*?<\/w:tabs>/g)).map((m) => [
    m.index!,
    m.index! + m[0].length,
  ]);
  const parts: TextPart[] = [];
  let text = "";
  for (const m of Array.from(para.matchAll(/(<w:t(?:\s[^>]*)?>)((?:(?!<\/w:t>)[\s\S])*)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g))) {
    if (stops.some(([a, b]) => m.index! >= a && m.index! < b)) continue;
    if (m[3]) {
      text += m[3] === "tab" ? "\t" : "\n";
      continue;
    }
    const units = unitsOf(m[2]);
    parts.push({ at: m.index!, open: m[1], innerAt: m.index! + m[1].length, raw: m[2], units, from: text.length });
    text += units.map((u) => u.ch).join("");
  }
  return { text, parts };
}
function putInRange(para: string, start: number, end: number, value: string): string {
  const { parts } = readParagraph(para);
  const reach = parts
    .map((p) => {
      let at = p.from;
      const inside = p.units.map((u) => {
        const here = at >= start && at < end;
        at += u.ch.length;
        return here;
      });
      return { p, inside, n: inside.filter(Boolean).length };
    })
    .filter((r) => r.n > 0);
  if (!reach.length) return para;
  const most = reach.reduce((best, r) => (r.n > best.n ? r : best), reach[0]);
  let out = para;
  for (const r of [...reach].reverse()) {
    const first = r.inside.indexOf(true),
      last = r.inside.lastIndexOf(true);
    const raw = `${r.p.units
      .slice(0, first)
      .map((u) => u.raw)
      .join("")}${r === most ? escapeXml(value) : ""}${r.p.units
      .slice(last + 1)
      .map((u) => u.raw)
      .join("")}`;
    out = `${out.slice(0, r.p.at)}<w:t xml:space="preserve">${raw}${out.slice(r.p.innerAt + r.p.raw.length)}`;
  }
  return out;
}
function joinSplitBlanks(para: string, tokens: string[]): string {
  let out = para;
  for (const token of tokens) {
    if (!token) continue;
    for (let from = 0, guard = 0; guard < 200; guard++) {
      const { text, parts } = readParagraph(out);
      const at = text.indexOf(token, from);
      if (at < 0) break;
      from = at + token.length;
      const whole = parts.some((p) => at >= p.from && at + token.length <= p.from + p.units.reduce((n, u) => n + u.ch.length, 0));
      if (!whole) out = putInRange(out, at, at + token.length, token);
    }
  }
  return out;
}
function mergeRuns(xml: string, tokens?: string[]): string {
  return xml.replace(PARAGRAPH, (para) => {
    if (tokens) {
      const wanted = [...tokens, "[[", "]]"];
      if (!splitToken(para, wanted)) return para;
      const same = joinParagraph(para, false);
      if (!splitToken(same, wanted)) return same;
      const own = joinSplitBlanks(same, wanted);
      return splitToken(own, wanted) ? joinParagraph(para, true) : own;
    }
    return joinParagraph(para, true);
  });
}
const BARE_WORD = /^[A-Za-z][A-Za-z ]*:?$/;
const aloneOnLine = (token: string): RegExp =>
  new RegExp(`^${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${token.endsWith(":") ? "" : ":?"}$`);
function fillWholeParagraphs(xml: string, token: string, value: string): string {
  const want = aloneOnLine(token);
  return xml.replace(PARAGRAPH, (para) => {
    const text = xmlToText(para).trim();
    if (!want.test(text)) return para;
    const labelled = text.endsWith(":");
    if (!labelled) return replaceParagraphText(para, value);
    const runs = para.match(RUN) ?? [];
    const lastRun = runs[runs.length - 1] ?? "";
    const rPr = runParts(lastRun)?.rPr ?? "";
    const endsOnTab = xmlToText(para).replace(/\n+$/, "").endsWith("\t");
    return para.replace(
      /<\/w:p>$/,
      `<w:r>${rPr}${endsOnTab ? "" : "<w:tab/>"}<w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r></w:p>`,
    );
  });
}
export type WordTextMode = "form" | "stored";
export function wordText(buffer: Buffer, mode: WordTextMode): string {
  const zip = new PizZip(buffer);
  const xml = zip.file(DOC_PART)?.asText() ?? "";
  if (mode === "form") return xmlToText(xml);
  const final = xml.replace(/<w:(del|moveFrom)\b[^>]*\/>/g, "").replace(/<w:(del|moveFrom)\b[^>]*>[\s\S]*?<\/w:\1>/g, "");
  return xmlToText(final)
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
export function textOf(buffer: Buffer): string {
  return wordText(buffer, "form");
}
/**
 * A blank drawn as a line of underscores ("Name: ______") becomes a blank in square brackets named after the words
 * just before it on its line, so it can be listed, mapped and filled. A file with none comes back unchanged.
 * Three or more underscores in a row is the format read; what the words before it mean is not.
 */
export function nameUnderscores(buffer: Buffer): { buffer: Buffer; named: string[] } {
  const zip = new PizZip(buffer);
  const original = zip.file(DOC_PART)?.asText() ?? "";
  if (!/_{3,}/.test(xmlToText(original))) return { buffer, named: [] };
  const named: string[] = [];
  const xml = mergeRuns(original).replace(PARAGRAPH, (para) => {
    const text = readParagraph(para).text;
    const lines = [...text.matchAll(/_{3,}/g)];
    const tokens = lines.map((m, i) => {
      const since = i ? lines[i - 1].index + lines[i - 1][0].length : 0;
      const before =
        text
          .slice(since, m.index)
          .split(/[\n\t]/)
          .at(-1) ?? "";
      const base =
        before
          .replace(/[[\]]/g, "")
          .replace(/[\s:.,;]+$/, "")
          .replace(/^[\s:.,;]+/, "")
          .slice(-60)
          .trim() || "Blank";
      let token = `[${base}]`;
      for (let n = 2; named.includes(token); n++) token = `[${base} ${n}]`;
      named.push(token);
      return token;
    });
    // From the last to the first, so the places of the earlier ones still hold.
    return lines.reduceRight((p, m, i) => putInRange(p, m.index, m.index + m[0].length, tokens[i]), para);
  });
  zip.file(DOC_PART, xml);
  return { buffer: zip.generate({ type: "nodebuffer", compression: "DEFLATE" }), named };
}
const ROW_MARK = /\[\[row:([a-z]+)\]\]/i;
/** The kinds of table row a file asks to have repeated, and whether one sits in a table inside a table (not supported). */
export function repeatedRows(buffer: Buffer): { kinds: string[]; nested: boolean } {
  const xml = mergeRuns(new PizZip(buffer).file(DOC_PART)?.asText() ?? "");
  const rows = (xml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? []).filter((r) => ROW_MARK.test(xmlToText(r)));
  return {
    kinds: [...new Set([...xmlToText(xml).matchAll(new RegExp(ROW_MARK.source, "gi"))].map((m) => m[1].toLowerCase()))],
    nested: rows.some((r) => r.includes("<w:tbl")) || (ROW_MARK.test(xmlToText(xml)) && !rows.length),
  };
}
/**
 * Repeats each table row that carries a mark like [[row:medication]], once per entry. In the copies every blank gets
 * its number, "[Dose]" becoming "[Dose #2]". With no entries the row stays once and says "None stated".
 */
export function repeatRows(buffer: Buffer, counts: Record<string, number>): Buffer {
  const zip = new PizZip(buffer);
  const original = zip.file(DOC_PART)?.asText() ?? "";
  if (!ROW_MARK.test(xmlToText(original)) && !ROW_MARK.test(xmlToText(mergeRuns(original)))) return buffer;
  const xml = mergeRuns(original).replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (row) => {
    const kind = ROW_MARK.exec(xmlToText(row))?.[1].toLowerCase();
    if (!kind) return row;
    const n = counts[kind] ?? 0;
    const write = (i: number): string =>
      row.replace(PARAGRAPH, (para) => {
        const text = readParagraph(para).text;
        const found = [...text.matchAll(/\[\[row:[a-z]+\]\]|\[[^[\]\n]{1,60}\]/gi)];
        return found.reduceRight((p, m) => {
          const mark = m[0].startsWith("[[");
          const now = mark ? (n ? "" : "None stated") : n ? `${m[0].slice(0, -1)} #${i}]` : "";
          return putInRange(p, m.index, m.index + m[0].length, now);
        }, para);
      });
    return n ? Array.from({ length: n }, (_, i) => write(i + 1)).join("") : write(0);
  });
  zip.file(DOC_PART, xml);
  return zip.generate({ type: "nodebuffer", compression: "DEFLATE" });
}
const LETTERHEAD_PART = /^word\/(header|footer)\d*\.xml$/;
/** The words in a file's headers and footers, so a blank marked only there is found too. */
export function letterheadWords(buffer: Buffer): string {
  const zip = new PizZip(buffer);
  return zip
    .file(LETTERHEAD_PART)
    .map((part) => xmlToText(part.asText()))
    .join("\n");
}
/** A blank in square brackets. In a letterhead it is replaced where it stands; nothing else there is written into. */
const inBrackets = (t: string): boolean => t.startsWith("[") && t.endsWith("]");
function writtenAsBlank(token: string): boolean {
  const t = String(token ?? "").trim();
  if (t.length < 2) return false;
  return (
    (t.startsWith("(") && t.endsWith(")")) ||
    (t.length > 2 && t.startsWith("*") && t.endsWith("*")) ||
    t.startsWith("#") ||
    t.startsWith("$")
  );
}
const WRITTEN_AS_BLANK = /\([^()\n]*\)|\*[^*\n]+\*|[#$][A-Za-z][A-Za-z0-9]*/g;
function marksInLine(line: string, outside = ""): string[] {
  const bare = outside
    ? String(line ?? "")
        .split(outside)
        .join(" ")
    : String(line ?? "");
  return Array.from(new Set(bare.match(WRITTEN_AS_BLANK) ?? []));
}
function xmlToText(xml: string): string {
  return xml
    .replace(/<w:tabs>[\s\S]*?<\/w:tabs>/g, "")
    .replace(/<w:p\b[^>]*\/>/g, "\n")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<w:tab\b[^>]*\/>/g, "\t")
    .replace(/<w:br\b[^>]*\/>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}
export type FillResult = {
  buffer: Buffer;
  filled: string[];
  unfilled: string[];
  removedClauses: string[];
  added?: boolean;
  notTaken?: NotTaken[];
};
export type BlankNaming = {
  part?: string;
  everyPlace?: boolean;
  ofRecord?: boolean;
};
type NotTaken = {
  token: string;
  why: "inside" | "places" | "part" | "absent";
  lines: string[];
  marks?: string[];
};
function placesIn(text: string, token: string): number[] {
  const out: number[] = [];
  const runsOn = (i: number) => (token.endsWith("_") && text[i + token.length] === "_") || (token.startsWith("_") && text[i - 1] === "_");
  if (token)
    for (let i = text.indexOf(token); i >= 0; i = text.indexOf(token, i + 1))
      if (!runsOn(i)) {
        out.push(i);
        i += token.length - 1;
      }
  return out;
}
function lineAround(text: string, at: number, length: number): string {
  return `${at > 60 ? "…" : ""}${text.slice(Math.max(0, at - 60), at + length + 60)}${at + length + 60 < text.length ? "…" : ""}`
    .replace(/\s+/g, " ")
    .trim();
}
function wholeWordAt(text: string, token: string): number[] {
  const wordChar = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);
  return placesIn(text, token).filter((at) => !wordChar(text[at - 1]) && !wordChar(text[at + token.length]));
}
function replaceWholeWords(xml: string, token: string, value: string): string {
  return xml.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, open: string, text: string, close: string) => {
    const at = wholeWordAt(text, escapeXml(token));
    if (!at.length) return `${open}${text}${close}`;
    let t = text;
    for (const i of at.reverse()) t = `${t.slice(0, i)}${escapeXml(value)}${t.slice(i + escapeXml(token).length)}`;
    return `${open}${t}${close}`;
  });
}
export function fillDocx(
  buffer: Buffer,
  values: Record<string, string>,
  includeClauses?: string[],
  blanks?: string[],
  addAfter?: {
    after: string;
    label: string;
    text: string;
  },
  naming?: Record<string, BlankNaming | undefined>,
): FillResult {
  const zip = new PizZip(buffer);
  const original = zip.file(DOC_PART)?.asText();
  if (!original) throw new Error("That file does not look like a Word document.");
  const recordName = (t: string): boolean =>
    !!naming?.[t]?.ofRecord && naming[t]!.everyPlace !== false && !naming[t]!.part && t.trim().includes(" ");
  const everywhere = (t: string): boolean => (!!naming?.[t]?.everyPlace && naming[t]!.part === t) || recordName(t);
  let xml = mergeRuns(
    original,
    Object.keys(values).filter((t) => everywhere(t) || (!BARE_WORD.test(t) && !naming?.[t]?.part)),
  );
  let added = false;
  if (addAfter) {
    const next = addLineAfter(xml, addAfter.after, addAfter.label, addAfter.text);
    added = next !== xml;
    xml = next;
  }
  let removedClauses: string[] = [];
  if (includeClauses) {
    const applied = applyClauseBlocks(xml, includeClauses);
    xml = applied.xml;
    removedClauses = applied.removed;
  }
  const filled: string[] = [];
  const notTaken: NotTaken[] = [];
  const decided = new Set<string>();
  if (naming) {
    const paras = Array.from(xml.matchAll(PARAGRAPH)).map((m) => ({ at: m.index!, xml: m[0], text: readParagraph(m[0]).text }));
    const textParas = paras.map((p, i) => ({ p, i })).filter((x) => x.p.text.trim());
    const standsAcross = (token: string) => {
      const ls = token.split("\n");
      const out: Array<{
        i: number;
        at: number;
        line: string;
      }> = [];
      for (let k = ls.length - 1; k < textParas.length; k++) {
        const run = textParas.slice(k - ls.length + 1, k + 1);
        const ok = run.every((x, j) =>
          j === 0 ? x.p.text.endsWith(ls[0]) : j === ls.length - 1 ? x.p.text.startsWith(ls[j]) : x.p.text === ls[j],
        );
        if (ok)
          out.push({
            i: run[run.length - 1].i,
            at: -(token.length - ls[ls.length - 1].length),
            line: lineAround(run[run.length - 1].p.text, 0, ls[ls.length - 1].length),
          });
      }
      return out;
    };
    const stands = (token: string) =>
      token.includes("\n")
        ? standsAcross(token)
        : paras.flatMap((p, i) => placesIn(p.text, token).map((at) => ({ i, at, line: lineAround(p.text, at, token.length) })));
    const puts: Array<{
      i: number;
      start: number;
      end: number;
      value: string;
      token: string;
    }> = [];
    for (const token of Array.from(new Set([...Object.keys(naming).filter((t) => naming[t]), ...Object.keys(values)]))) {
      const v = (values[token] ?? "").trim();
      const how = naming[token] ?? {};
      const places = stands(token);
      const lines = Array.from(new Set(places.map((x) => x.line))).slice(0, 6);
      const not = (why: NotTaken["why"]) => {
        decided.add(token);
        notTaken.push({ token, why, lines });
      };
      if (everywhere(token)) {
        if (!places.length) not("absent");
        continue;
      }
      if (how.part) {
        const inWords = placesIn(token, how.part);
        if (!places.length) not("absent");
        else if (places.length > 1) not("places");
        else if (inWords.length !== 1 || places[0].at + inWords[0] < 0) not("part");
        else {
          decided.add(token);
          if (v)
            puts.push({
              i: places[0].i,
              start: places[0].at + inWords[0],
              end: places[0].at + inWords[0] + how.part.length,
              value: v,
              token,
            });
        }
      } else if (BARE_WORD.test(token)) {
        const alone = paras.filter((p) => aloneOnLine(token).test(p.text.trim())).length;
        if (!alone && places.length) {
          not("inside");
          const marks = Array.from(new Set(places.flatMap((x) => marksInLine(paras[x.i].text, token))));
          if (marks.length) notTaken[notTaken.length - 1].marks = marks;
        } else if (!alone) not("absent");
        else if (alone > 1 && !how.everyPlace) not("places");
      } else if (places.length > 1 && !how.everyPlace) not("places");
    }
    puts.sort((a, b) => b.i - a.i || b.start - a.start);
    let lastStart = Infinity,
      lastPara = -1;
    for (const put of puts) {
      const p = paras[put.i];
      if (put.i === lastPara && put.end > lastStart) {
        notTaken.push({ token: put.token, why: "part", lines: [] });
        continue;
      }
      const next = putInRange(p.xml, put.start, put.end, put.value);
      xml = `${xml.slice(0, p.at)}${next}${xml.slice(p.at + p.xml.length)}`;
      p.xml = next;
      lastPara = put.i;
      lastStart = put.start;
      filled.push(put.token);
    }
  }
  for (const [token, value] of Object.entries(values)) {
    const v = (value ?? "").trim();
    if (!v || decided.has(token)) continue;
    const before = xml;
    const held = xmlForms(token).find((t) => xml.includes(t));
    xml =
      BARE_WORD.test(token) && !everywhere(token) ? fillWholeParagraphs(xml, token, v) : held ? xml.split(held).join(escapeXml(v)) : xml;
    if (xml !== before) filled.push(token);
  }
  const refused = new Set(notTaken.filter((n) => n.why !== "absent").map((n) => n.token));
  const sameEverywhere = (t: string): boolean =>
    !!naming?.[t] &&
    !naming[t]!.part &&
    (naming[t]!.everyPlace === true || (naming[t]!.ofRecord === true && naming[t]!.everyPlace !== false));
  const forLetterhead = Object.entries(values).filter(
    ([t, v]) =>
      (v ?? "").trim() &&
      (writtenAsBlank(t) || inBrackets(t) || sameEverywhere(t)) &&
      !refused.has(t) &&
      (!naming?.[t]?.part || everywhere(t)),
  );
  if (forLetterhead.length) {
    for (const part of zip.file(LETTERHEAD_PART)) {
      const before = part.asText();
      let px = mergeRuns(
        before,
        forLetterhead.map(([t]) => t),
      );
      let wrote = false;
      for (const [t, v] of forLetterhead) {
        if (!writtenAsBlank(t) && !inBrackets(t)) {
          const next = replaceWholeWords(px, t, v.trim());
          if (next === px) continue;
          px = next;
          wrote = true;
          if (!filled.includes(t)) filled.push(t);
          continue;
        }
        const held = xmlForms(t).find((f) => px.includes(f));
        if (!held) continue;
        px = px.split(held).join(escapeXml(v.trim()));
        wrote = true;
        if (!filled.includes(t)) filled.push(t);
      }
      if (wrote) zip.file(part.name, px);
    }
    for (let i = notTaken.length - 1; i >= 0; i--)
      if (notTaken[i].why === "absent" && filled.includes(notTaken[i].token)) notTaken.splice(i, 1);
  }
  const unfilled = (blanks ?? Object.keys(values)).filter((t) => !filled.includes(t));
  zip.file(DOC_PART, xml);
  return {
    buffer: zip.generate({ type: "nodebuffer", compression: "DEFLATE" }),
    filled,
    unfilled,
    removedClauses,
    added,
    ...(naming ? { notTaken } : {}),
  };
}
function addLineAfter(xml: string, token: string, label: string, text: string): string {
  const paras = Array.from(xml.matchAll(PARAGRAPH)).filter((m) => textsOf(m[0]).some((t) => t.includes(token)));
  const hit = paras[paras.length - 1];
  if (!hit || hit.index == null) return xml;
  const para = hit[0];
  const pPr = /^<w:p\b[^>]*>(<w:pPr>(?:(?!<\/w:pPr>)[\s\S])*<\/w:pPr>)?/.exec(para)?.[1] ?? "";
  const runs = para.match(RUN) ?? [];
  const firstRPr = runParts(runs.find((r) => textRun(r)) ?? "")?.rPr ?? "";
  const blankRPr = runParts(runs.find((r) => textsOf(r).some((t) => t.includes(token))) ?? "")?.rPr ?? "";
  const line = `<w:p>${pPr}<w:r>${firstRPr}<w:t xml:space="preserve">${escapeXml(label)} </w:t></w:r><w:r>${blankRPr}<w:tab/><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
  const at = hit.index + para.length;
  return `${xml.slice(0, at)}${line}${xml.slice(at)}`;
}
const CLAUSE_OPEN = /\[\[clause:([a-z0-9_-]+)\]\]/i;
const CLAUSE_CLOSE = /\[\[\/clause\]\]/i;
function replaceParagraphText(para: string, text: string): string {
  const pPr = para.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
  const rPr = para.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
  const open = para.match(/^<w:p\b[^>]*>/)?.[0] ?? "<w:p>";
  return `${open}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}
function applyClauseBlocks(
  xml: string,
  include: string[],
): {
  xml: string;
  removed: string[];
} {
  const chosen = new Set(include.map((c) => c.toLowerCase()));
  const paragraphs = xml.match(PARAGRAPH) ?? [];
  if (!paragraphs.length) return { xml, removed: [] };
  const removed: string[] = [];
  let out = xml;
  // Each paragraph is replaced where it stands, so an identical paragraph elsewhere is never the one removed.
  let from = 0;
  const put = (para: string, now: string): void => {
    const at = out.indexOf(para, from);
    out = out.slice(0, at) + now + out.slice(at + para.length);
    from = at + now.length;
  };
  let inside: string | null = null;
  let keeping = true;
  const MARKER = new RegExp(`${CLAUSE_OPEN.source}|${CLAUSE_CLOSE.source}`, "gi");
  const stripMarkers = (para: string) => para.replace(new RegExp(`${CLAUSE_OPEN.source}|${CLAUSE_CLOSE.source}`, "gi"), "");
  for (const para of paragraphs) {
    const plain = xmlToText(para);
    const markers = Array.from(plain.matchAll(MARKER));
    if (!markers.length) {
      put(para, inside !== null && !keeping ? "" : para);
      continue;
    }
    let cursor = 0;
    let keptText = "";
    const take = (upTo: number) => {
      const piece = plain.slice(cursor, upTo);
      if (inside === null || keeping) keptText += piece;
    };
    for (const m of markers) {
      take(m.index ?? 0);
      cursor = (m.index ?? 0) + m[0].length;
      const open = new RegExp(CLAUSE_OPEN.source, "i").exec(m[0]);
      if (open) {
        inside = open[1].toLowerCase();
        keeping = chosen.has(inside);
        if (!keeping && !removed.includes(inside)) removed.push(inside);
      } else {
        if (inside === null) throw new Error("This template closes an optional block that was never opened.");
        inside = null;
        keeping = true;
      }
    }
    take(plain.length);
    if (!keptText.trim()) {
      put(para, "");
    } else if (keptText.replace(/\s+/g, "") === plain.replace(MARKER, "").replace(/\s+/g, "")) {
      put(para, stripMarkers(para));
    } else {
      put(para, replaceParagraphText(para, keptText));
    }
  }
  if (inside !== null) {
    throw new Error(`This template opens the optional block "${inside}" and never closes it.`);
  }
  return { xml: out, removed };
}
