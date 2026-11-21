/**
 * Filling an organisation's own Word (.docx) template: find the blanks, replace only the blank text, keep everything else as the file had it. Also the one reader of a Word file's text.
 * Copied from the OpenJetty engine (MIT). See server/engine/README.md.
 */
import PizZip from "pizzip";
const DOC_PART = "word/document.xml";
export function xmlForms(token: string): string[] {
    const three = token.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return Array.from(new Set([escapeXml(token), three, token]));
}
export function escapeXml(s: string): string {
    return String(s ?? "")
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
const NOISE = /<w:(?:proofErr|bookmarkStart|bookmarkEnd|lastRenderedPageBreak|noBreakHyphen)\b[^>]*\/?>(?:<\/w:(?:bookmarkStart|bookmarkEnd)>)?/g;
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
    if (!parts)
        return run;
    const pieces: Array<{
        mark: boolean;
        xml: string;
    }> = [];
    let rest = parts.body;
    while (rest.length) {
        const mark = LAYOUT_MARK.exec(rest);
        const text = mark ? null : TEXT_PART.exec(rest);
        const hit = mark ?? text;
        if (!hit)
            return run;
        const last = pieces[pieces.length - 1];
        if (last && last.mark === !!mark && !!mark)
            last.xml += hit[0];
        else
            pieces.push({ mark: !!mark, xml: hit[0] });
        rest = rest.slice(hit[0].length);
    }
    if (pieces.length < 2)
        return run;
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
    if (!runs || runs.length < 2)
        return para;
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
        if (held)
            out.push(held.joined ? `${held.open}${held.rPr}<w:t xml:space="preserve">${held.text}</w:t></w:r>` : held.raw);
        held = null;
    };
    runs.forEach((run, i) => {
        const t = textRun(run);
        if (held && t && (all || t.rPr === held.rPr)) {
            held.text += t.text;
            held.joined = true;
            pending = "";
        }
        else {
            flush();
            out.push(pending);
            pending = "";
            if (t)
                held = { ...t, raw: run, joined: false };
            else
                out.push(run);
        }
        const between = pieces[i + 1] ?? "";
        if (between.trim() || i === runs.length - 1) {
            flush();
            out.push(between);
        }
        else if (held)
            pending = between;
        else
            out.push(between);
    });
    flush();
    return out.join("");
}
function joinParagraph(para: string, all: boolean): string {
    return joinRuns(para.replace(NOISE, "").replace(RUN, splitAtLayoutMarks), all);
}
const textsOf = (para: string): string[] => Array.from(para.matchAll(/<w:t(?:\s[^>]*)?>((?:(?!<\/w:t>)[\s\S])*)<\/w:t>/g)).map((m) => xmlToText(m[1]));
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
const unitsOf = (raw: string): Array<{
    raw: string;
    ch: string;
}> => (raw.match(/&(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);|[\s\S]/g) ?? []).map((u) => {
    if (u.length === 1)
        return { raw: u, ch: u };
    const n = /^&#x([0-9a-fA-F]+);$/.exec(u)?.[1];
    const d = /^&#(\d+);$/.exec(u)?.[1];
    return { raw: u, ch: ENTITY[u] ?? (n ? String.fromCodePoint(parseInt(n, 16)) : d ? String.fromCodePoint(Number(d)) : u) };
});
function readParagraph(para: string): {
    text: string;
    parts: TextPart[];
} {
    const stops: Array<[
        number,
        number
    ]> = Array.from(para.matchAll(/<w:tabs>[\s\S]*?<\/w:tabs>/g)).map((m) => [m.index!, m.index! + m[0].length]);
    const parts: TextPart[] = [];
    let text = "";
    for (const m of Array.from(para.matchAll(/(<w:t(?:\s[^>]*)?>)((?:(?!<\/w:t>)[\s\S])*)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g))) {
        if (stops.some(([a, b]) => m.index! >= a && m.index! < b))
            continue;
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
export function putInRange(para: string, start: number, end: number, value: string): string {
    const { parts } = readParagraph(para);
    const reach = parts.map((p) => {
        let at = p.from;
        const inside = p.units.map((u) => { const here = at >= start && at < end; at += u.ch.length; return here; });
        return { p, inside, n: inside.filter(Boolean).length };
    }).filter((r) => r.n > 0);
    if (!reach.length)
        return para;
    const most = reach.reduce((best, r) => (r.n > best.n ? r : best), reach[0]);
    let out = para;
    for (const r of [...reach].reverse()) {
        const first = r.inside.indexOf(true), last = r.inside.lastIndexOf(true);
        const raw = `${r.p.units.slice(0, first).map((u) => u.raw).join("")}${r === most ? escapeXml(value) : ""}${r.p.units.slice(last + 1).map((u) => u.raw).join("")}`;
        out = `${out.slice(0, r.p.at)}<w:t xml:space="preserve">${raw}${out.slice(r.p.innerAt + r.p.raw.length)}`;
    }
    return out;
}
function joinSplitBlanks(para: string, tokens: string[]): string {
    let out = para;
    for (const token of tokens) {
        if (!token)
            continue;
        for (let from = 0, guard = 0; guard < 200; guard++) {
            const { text, parts } = readParagraph(out);
            const at = text.indexOf(token, from);
            if (at < 0)
                break;
            from = at + token.length;
            const whole = parts.some((p) => at >= p.from && at + token.length <= p.from + p.units.reduce((n, u) => n + u.ch.length, 0));
            if (!whole)
                out = putInRange(out, at, at + token.length, token);
        }
    }
    return out;
}
export function mergeRuns(xml: string, tokens?: string[]): string {
    return xml.replace(PARAGRAPH, (para) => {
        if (tokens) {
            const wanted = [...tokens, "[[", "]]"];
            if (!splitToken(para, wanted))
                return para;
            const same = joinParagraph(para, false);
            if (!splitToken(same, wanted))
                return same;
            const own = joinSplitBlanks(same, wanted);
            return splitToken(own, wanted) ? joinParagraph(para, true) : own;
        }
        return joinParagraph(para, true);
    });
}
export type Placeholder = {
    token: string;
    label: string;
    count: number;
    trailingWord: string;
    leadingWord?: string;
    leadingMark?: string;
    trailingWords?: string;
    rowLabel: string;
};
export function blankTokensOf(text: string, keys: string[]): Map<string, string> {
    const out = new Map<string, string>();
    const named = new Set(keys.map((k) => String(k ?? "").trim()));
    const wholeLines = new Set((text ?? "").split("\n").map((l) => l.trim().replace(/:$/, "")));
    for (const raw of keys) {
        const k = String(raw ?? "").trim();
        if (!k)
            continue;
        const marked = wholeLines.has(k) ? undefined
            : [`(${k})`, `*${k}*`, `#${k}`, `$${k}`].find((t) => !named.has(t) && (text ?? "").includes(t));
        const asGiven = marked ?? k;
        const inBrackets = bracketedBlank(asGiven);
        out.set(raw, (text ?? "").includes(inBrackets) ? inBrackets : asGiven);
    }
    return out;
}
export function bracketedBlank(token: string): string {
    const t = String(token ?? "").trim();
    const groups = t.match(/\([^()]*\)/g);
    return groups && groups.length === 1 && groups[0] !== t ? groups[0] : t;
}
const NOT_A_SIGN = new RegExp("[\\p{L}\\p{N}(\\[{\"'“‘:]", "u");
export function aroundBlank(before: string, after: string): {
    leadingMark?: string;
    trailingWords?: string;
} {
    const run = before.match(/(\S+)$/)?.[1] ?? "";
    const mark = run && !NOT_A_SIGN.test(run) ? run : "";
    const phrase = after.split(/[.;:()\[\]]/)[0].trim().split(/\s+/).filter(Boolean).slice(0, 8).join(" ");
    return { ...(mark ? { leadingMark: mark } : {}), ...(phrase ? { trailingWords: phrase } : {}) };
}
const PRINTED_BLANK = /<<[^<>\n]{1,60}>>|<[^<>\s][^<>\n]{0,59}>|\{\{[^{}\n]{1,60}\}\}|\{[^{}\n]{1,60}\}|\[[ _\u00a0]+\]|\([ _\u00a0]{3,}\)|_{3,}/g;
export const EMPTY_CELL_LINE = "____________";
export function formBytes(buffer: Buffer): Buffer {
    const zip = new PizZip(buffer);
    const part = zip.file(DOC_PART);
    if (!part)
        return buffer;
    const xml = part.asText();
    const cellText = (cell: string) => Array.from(cell.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g) as Iterable<RegExpMatchArray>).map((m) => m[1]).join("").trim();
    let changed = false;
    const out = xml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (row) => {
        let seenText = false;
        return row.replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, (cell) => {
            if (cellText(cell)) {
                seenText = true;
                return cell;
            }
            if (!seenText || cell.includes("<w:tbl"))
                return cell;
            changed = true;
            const run = `<w:r><w:t xml:space="preserve">${EMPTY_CELL_LINE}</w:t></w:r>`;
            if (/<w:p\b[^>]*\/>/.test(cell) && !/<w:p\b[^>]*[^/]>/.test(cell))
                return cell.replace(/<w:p\b([^>]*)\/>/, `<w:p$1>${run}</w:p>`);
            return cell.replace(/<\/w:p>/, `${run}</w:p>`);
        });
    });
    if (!changed)
        return buffer;
    zip.file(DOC_PART, out);
    return zip.generate({ type: "nodebuffer" }) as Buffer;
}
export function placesInText(text: string, token: string): number[] {
    return placesIn(text ?? "", token);
}
export function printedBlanks(text: string): Array<{
    token: string;
    part: string;
    rowLabel: string;
}> {
    const lines = (text ?? "").split("\n");
    const once = (t: string) => placesInText(text, t).length === 1;
    const hasWords = (t: string) => NOT_A_SIGN.test(t.replace(PRINTED_BLANK, ""));
    const out: Array<{
        token: string;
        part: string;
        rowLabel: string;
    }> = [];
    lines.forEach((line, n) => {
        const runs = Array.from(line.matchAll(PRINTED_BLANK) as Iterable<RegExpMatchArray>).map((m) => ({ at: m.index!, run: m[0] }));
        const above = lines.slice(0, n).reverse().find((l) => l.trim()) ?? "";
        runs.forEach((r, k) => {
            const from = k ? runs[k - 1].at + runs[k - 1].run.length : 0;
            const to = k + 1 < runs.length ? runs[k + 1].at : line.length;
            const before = line.slice(from, r.at), after = line.slice(r.at + r.run.length, to);
            const candidates = [
                ...(before.trim() ? [`${before.trimStart()}${r.run}`] : []),
                ...(after.trim() ? [`${r.run}${after.trimEnd()}`] : []),
                ...(above ? [`${above}\n${line.slice(0, r.at + r.run.length)}`] : []),
            ];
            const token = candidates.find((c) => once(c) && !out.some((o) => o.token === c)) ?? candidates[0] ?? r.run;
            const onLine = line.slice(0, r.at).trim().replace(/[:\-\u2013\u2014\s]+$/, "").trim();
            const caption = after.trim().match(/^\(([^()]+)\)/)?.[1]?.trim() ?? "";
            out.push({ token, part: r.run, rowLabel: (hasWords(onLine) ? onLine : caption || above.trim()).slice(-80) });
        });
    });
    return out;
}
export function blanksIn(text: string, tokens: string[], parts?: Record<string, string | undefined>): Placeholder[] {
    const lines = (text ?? "").split("\n");
    const out: Placeholder[] = [];
    for (const token of Array.from(new Set(tokens.map((t) => String(t ?? "").trim()).filter(Boolean)))) {
        let count = 0;
        let first: {
            line: string;
            at: number;
        } | null = null;
        const lead = token.includes("\n") ? token.slice(0, token.lastIndexOf("\n") + 1) : "";
        if (lead) {
            const at = placesInText(text, token);
            count = at.length;
            if (at.length) {
                const start = at[0] + lead.length;
                const lineStart = (text ?? "").lastIndexOf("\n", start - 1) + 1;
                const lineEnd = (text ?? "").indexOf("\n", start);
                first = { line: (text ?? "").slice(lineStart, lineEnd < 0 ? undefined : lineEnd), at: start - lineStart };
            }
        }
        else {
            for (const line of lines) {
                for (let i = line.indexOf(token); i >= 0; i = line.indexOf(token, i + token.length)) {
                    count++;
                    first ??= { line, at: i };
                }
            }
        }
        if (!first)
            continue;
        const part = parts?.[token];
        const partAt = part ? token.slice(lead.length).indexOf(part) : -1;
        const blank = part && partAt >= 0 ? part : token.slice(lead.length);
        const at = first.at + Math.max(0, partAt);
        const before = first.line.slice(0, at).trim().replace(/[:\-\u2013\u2014\s]+$/, "").trim();
        const after = first.line.slice(at + blank.length).trim();
        out.push({
            token, label: blank.replace(/^[(*#$]+|[)*:]+$/g, "").trim() || "blank", count,
            rowLabel: before.slice(-80),
            trailingWord: after.match(/^([A-Za-z]+)/)?.[1] ?? "",
            leadingWord: before.match(/([A-Za-z]+)$/)?.[1] ?? "",
            ...aroundBlank(first.line.slice(0, at), after),
        });
    }
    return out;
}
const BARE_WORD = /^[A-Za-z][A-Za-z ]*:?$/;
export const isBareWord = (token: string): boolean => BARE_WORD.test(token);
const aloneOnLine = (token: string): RegExp => new RegExp(`^${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${token.endsWith(":") ? "" : ":?"}$`);
export function standsAlone(text: string, token: string): boolean {
    const want = aloneOnLine(token);
    return (text ?? "").split("\n").some((l) => want.test(l.trim()));
}
export function standingMarks(pageText: string, marks: string[], within: string[]): Array<{
    mark: string;
    line: string;
}> {
    const out: Array<{
        mark: string;
        line: string;
    }> = [];
    const page = pageText ?? "";
    const held = new Array<boolean>(page.length).fill(false);
    for (const w of within)
        for (let at = w ? page.indexOf(w) : -1; at >= 0; at = page.indexOf(w, at + 1))
            held.fill(true, at, at + w.length);
    let from = 0;
    for (const raw of page.split("\n")) {
        const line = raw.split("").map((ch, i) => (held[from + i] ? "\u0000" : ch)).join("");
        for (const mark of marks)
            for (const at of placesIn(line, mark))
                out.push({ mark, line: lineAround(raw, at, mark.length) });
        from += raw.length + 1;
    }
    return out;
}
export function aroundMark(line: string, mark: string): string {
    const text = String(line ?? "").replace(/\s+/g, " ").trim();
    const at = mark ? text.indexOf(mark) : -1;
    if (at < 0)
        return text;
    const before = text.slice(0, at).trim().split(" ").filter(Boolean);
    const after = text.slice(at + mark.length).trim().split(" ").filter(Boolean);
    const kept = [...before.slice(-3), mark, ...after.slice(0, 3)].join(" ");
    return `${before.length > 3 ? "… " : ""}${kept}${after.length > 3 ? " …" : ""}`;
}
export function fillWholeParagraphs(xml: string, token: string, value: string): string {
    const want = aloneOnLine(token);
    return xml.replace(PARAGRAPH, (para) => {
        const text = xmlToText(para).trim();
        if (!want.test(text))
            return para;
        const labelled = text.endsWith(":");
        if (!labelled)
            return replaceParagraphText(para, value);
        const runs = para.match(RUN) ?? [];
        const lastRun = runs[runs.length - 1] ?? "";
        const rPr = runParts(lastRun)?.rPr ?? "";
        const endsOnTab = xmlToText(para).replace(/\n+$/, "").endsWith("\t");
        return para.replace(/<\/w:p>$/, `<w:r>${rPr}${endsOnTab ? "" : "<w:tab/>"}<w:t xml:space="preserve">${escapeXml(value)}</w:t></w:r></w:p>`);
    });
}
export function withTopLine(buffer: Buffer, text: string): Buffer {
    const t = String(text ?? "").trim();
    if (!t)
        return buffer;
    const zip = new PizZip(buffer);
    const xml = zip.file(DOC_PART)?.asText();
    if (!xml)
        return buffer;
    const at = xml.search(/<w:body[^>]*>/);
    if (at < 0)
        return buffer;
    const open = xml.slice(at).match(/<w:body[^>]*>/)![0];
    const line = `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${escapeXml(t)}</w:t></w:r></w:p>`;
    zip.file(DOC_PART, xml.slice(0, at + open.length) + line + xml.slice(at + open.length));
    return zip.generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
}
export type WordTextMode = "form" | "stored";
export function wordText(buffer: Buffer, mode: WordTextMode): string {
    const zip = new PizZip(buffer);
    const xml = zip.file(DOC_PART)?.asText() ?? "";
    if (mode === "form")
        return xmlToText(xml);
    const final = xml
        .replace(/<w:(del|moveFrom)\b[^>]*\/>/g, "")
        .replace(/<w:(del|moveFrom)\b[^>]*>[\s\S]*?<\/w:\1>/g, "");
    return xmlToText(final).split("\n").map((l) => l.trimEnd()).join("\n\n")
        .replace(/\n{3,}/g, "\n\n").trim();
}
export function textOf(buffer: Buffer): string {
    return wordText(buffer, "form");
}
const LETTERHEAD_PART = /^word\/(header|footer)\d*\.xml$/;
export function writtenAsBlank(token: string): boolean {
    const t = String(token ?? "").trim();
    if (t.length < 2)
        return false;
    return (t.startsWith("(") && t.endsWith(")")) || (t.length > 2 && t.startsWith("*") && t.endsWith("*")) || t.startsWith("#") || t.startsWith("$");
}
const WRITTEN_AS_BLANK = /\([^()\n]*\)|\*[^*\n]+\*|[#$][A-Za-z][A-Za-z0-9]*/g;
export function marksInLine(line: string, outside = ""): string[] {
    const bare = outside ? String(line ?? "").split(outside).join(" ") : String(line ?? "");
    return Array.from(new Set(bare.match(WRITTEN_AS_BLANK) ?? []));
}
export function formTextOf(buffer: Buffer): string {
    const body = textOf(buffer);
    const marked = letterheadText(buffer).split("\n").flatMap((line) => line.match(WRITTEN_AS_BLANK) ?? []);
    return marked.length ? `${body}\n${marked.join("\n")}` : body;
}
export function letterheadText(buffer: Buffer): string {
    const zip = new PizZip(buffer);
    return zip.file(LETTERHEAD_PART)
        .map((f) => xmlToText(f.asText())).join("\n")
        .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
}
export function letterheadHasPicture(buffer: Buffer): boolean {
    return new PizZip(buffer).file(LETTERHEAD_PART).some((f) => /<w:drawing[\s>]|<w:pict[\s>]/.test(f.asText()));
}
export function letterheadPartOf(buffer: Buffer, text: string): "header" | "footer" | null {
    const zip = new PizZip(buffer);
    for (const f of zip.file(LETTERHEAD_PART)) {
        if (xmlToText(f.asText()).indexOf(text) >= 0)
            return f.name.indexOf("footer") >= 0 ? "footer" : "header";
    }
    return null;
}
export function xmlToText(xml: string): string {
    return xml
        .replace(/<w:tabs>[\s\S]*?<\/w:tabs>/g, "")
        .replace(/<w:p\b[^>]*\/>/g, "\n")
        .replace(/<\/w:p>/g, "\n")
        .replace(/<w:tab\b[^>]*\/>/g, "\t")
        .replace(/<w:br\b[^>]*\/>/g, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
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
export type NotTaken = {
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
    return `${at > 60 ? "…" : ""}${text.slice(Math.max(0, at - 60), at + length + 60)}${at + length + 60 < text.length ? "…" : ""}`.replace(/\s+/g, " ").trim();
}
export function placesToName(buffer: Buffer, named: ReadonlyArray<{
    token: string;
    field?: string | null;
    everyPlace?: boolean;
}>, optional: string, written: readonly string[] = []): Array<{
    mark: string;
    line: string;
    where?: "letterhead";
}> {
    const tokens = [...named.map((p) => p.token), ...written].filter(Boolean).sort((a, b) => b.length - a.length);
    const masked = (line: string) => tokens.reduce((t, w) => t.split(w).join("\u0000".repeat(w.length)), line);
    const out: Array<{
        mark: string;
        line: string;
        where?: "letterhead";
    }> = [];
    const letterhead = letterheadText(buffer).split("\n");
    for (const raw of textOf(buffer).split("\n")) {
        const line = masked(raw).trim();
        if (!line)
            continue;
        if (BARE_WORD.test(line) && line.endsWith(":") && line.split(" ").length <= 3) {
            out.push({ mark: line, line });
            continue;
        }
        if (BARE_WORD.test(line) && !line.includes(" ") && letterhead.some((l) => wholeWordAt(l, line).length)) {
            if (!out.some((o) => o.mark === line))
                out.push({ mark: line, line });
            continue;
        }
        const dashes = line.split(/[\s\u0000]+/).filter((w) => /^[-\u2013\u2014]+$/.test(w));
        const single = dashes.filter((d) => d.length === 1 && d !== "\u2014");
        const marks = [...dashes.filter((d) => d.length >= 2), ...(single.length >= 2 ? single : [])];
        if (marks.length)
            out.push({ mark: marks[0], line: lineAround(raw, Math.max(0, raw.indexOf(marks[0])), marks[0].length) });
    }
    for (const p of named) {
        if (!p.field || p.field === optional || p.everyPlace !== undefined || (p.field.startsWith("$") && !(p as {
            part?: string;
        }).part) || writtenAsBlank(p.token))
            continue;
        const at = letterhead.find((l) => wholeWordAt(l, p.token).length);
        if (at)
            out.push({ mark: p.token, line: at.replace(/\s+/g, " ").trim(), where: "letterhead" });
    }
    return out;
}
export function wholeWordAt(text: string, token: string): number[] {
    const wordChar = (c: string | undefined) => !!c && /[A-Za-z0-9]/.test(c);
    return placesIn(text, token).filter((at) => !wordChar(text[at - 1]) && !wordChar(text[at + token.length]));
}
function replaceWholeWords(xml: string, token: string, value: string): string {
    return xml.replace(/(<w:t(?:\s[^>]*)?>)([^<]*)(<\/w:t>)/g, (_m, open: string, text: string, close: string) => {
        const at = wholeWordAt(text, escapeXml(token));
        if (!at.length)
            return `${open}${text}${close}`;
        let t = text;
        for (const i of at.reverse())
            t = `${t.slice(0, i)}${escapeXml(value)}${t.slice(i + escapeXml(token).length)}`;
        return `${open}${t}${close}`;
    });
}
export function fillDocx(buffer: Buffer, values: Record<string, string>, includeClauses?: string[], blanks?: string[], addAfter?: {
    after: string;
    label: string;
    text: string;
}, naming?: Record<string, BlankNaming | undefined>): FillResult {
    const zip = new PizZip(buffer);
    const original = zip.file(DOC_PART)?.asText();
    if (!original)
        throw new Error("That file does not look like a Word document.");
    const recordName = (t: string): boolean => !!naming?.[t]?.ofRecord && naming[t]!.everyPlace !== false && !naming[t]!.part && t.trim().includes(" ");
    const everywhere = (t: string): boolean => (!!naming?.[t]?.everyPlace && naming[t]!.part === t) || recordName(t);
    let xml = mergeRuns(original, Object.keys(values).filter((t) => everywhere(t) || (!BARE_WORD.test(t) && !naming?.[t]?.part)));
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
                const ok = run.every((x, j) => (j === 0 ? x.p.text.endsWith(ls[0]) : j === ls.length - 1 ? x.p.text.startsWith(ls[j]) : x.p.text === ls[j]));
                if (ok)
                    out.push({ i: run[run.length - 1].i, at: -(token.length - ls[ls.length - 1].length), line: lineAround(run[run.length - 1].p.text, 0, ls[ls.length - 1].length) });
            }
            return out;
        };
        const stands = (token: string) => token.includes("\n") ? standsAcross(token)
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
            const not = (why: NotTaken["why"]) => { decided.add(token); notTaken.push({ token, why, lines }); };
            if (everywhere(token)) {
                if (!places.length)
                    not("absent");
                continue;
            }
            if (how.part) {
                const inWords = placesIn(token, how.part);
                if (!places.length)
                    not("absent");
                else if (places.length > 1)
                    not("places");
                else if (inWords.length !== 1 || places[0].at + inWords[0] < 0)
                    not("part");
                else {
                    decided.add(token);
                    if (v)
                        puts.push({ i: places[0].i, start: places[0].at + inWords[0], end: places[0].at + inWords[0] + how.part.length, value: v, token });
                }
            }
            else if (BARE_WORD.test(token)) {
                const alone = paras.filter((p) => aloneOnLine(token).test(p.text.trim())).length;
                if (!alone && places.length) {
                    not("inside");
                    const marks = Array.from(new Set(places.flatMap((x) => marksInLine(paras[x.i].text, token))));
                    if (marks.length)
                        notTaken[notTaken.length - 1].marks = marks;
                }
                else if (!alone)
                    not("absent");
                else if (alone > 1 && !how.everyPlace)
                    not("places");
            }
            else if (places.length > 1 && !how.everyPlace)
                not("places");
        }
        puts.sort((a, b) => b.i - a.i || b.start - a.start);
        let lastStart = Infinity, lastPara = -1;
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
        if (!v || decided.has(token))
            continue;
        const before = xml;
        const held = xmlForms(token).find((t) => xml.includes(t));
        xml = BARE_WORD.test(token) && !everywhere(token) ? fillWholeParagraphs(xml, token, v) : held ? xml.split(held).join(escapeXml(v)) : xml;
        if (xml !== before)
            filled.push(token);
    }
    const refused = new Set(notTaken.filter((n) => n.why !== "absent").map((n) => n.token));
    const sameEverywhere = (t: string): boolean => !!naming?.[t] && !naming[t]!.part && (naming[t]!.everyPlace === true || (naming[t]!.ofRecord === true && naming[t]!.everyPlace !== false));
    const forLetterhead = Object.entries(values).filter(([t, v]) => (v ?? "").trim() && (writtenAsBlank(t) || sameEverywhere(t)) && !refused.has(t) && (!naming?.[t]?.part || everywhere(t)));
    if (forLetterhead.length) {
        for (const part of zip.file(LETTERHEAD_PART)) {
            const before = part.asText();
            let px = mergeRuns(before, forLetterhead.map(([t]) => t));
            let wrote = false;
            for (const [t, v] of forLetterhead) {
                if (!writtenAsBlank(t)) {
                    const next = replaceWholeWords(px, t, v.trim());
                    if (next === px)
                        continue;
                    px = next;
                    wrote = true;
                    if (!filled.includes(t))
                        filled.push(t);
                    continue;
                }
                const held = xmlForms(t).find((f) => px.includes(f));
                if (!held)
                    continue;
                px = px.split(held).join(escapeXml(v.trim()));
                wrote = true;
                if (!filled.includes(t))
                    filled.push(t);
            }
            if (wrote)
                zip.file(part.name, px);
        }
        for (let i = notTaken.length - 1; i >= 0; i--)
            if (notTaken[i].why === "absent" && filled.includes(notTaken[i].token))
                notTaken.splice(i, 1);
    }
    const unfilled = (blanks ?? Object.keys(values)).filter((t) => !filled.includes(t));
    zip.file(DOC_PART, xml);
    return {
        buffer: zip.generate({ type: "nodebuffer", compression: "DEFLATE" }),
        filled, unfilled, removedClauses, added,
        ...(naming ? { notTaken } : {}),
    };
}
export function addLineAfter(xml: string, token: string, label: string, text: string): string {
    const paras = Array.from(xml.matchAll(PARAGRAPH)).filter((m) => textsOf(m[0]).some((t) => t.includes(token)));
    const hit = paras[paras.length - 1];
    if (!hit || hit.index == null)
        return xml;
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
export function findClauseBlocks(buffer: Buffer): string[] {
    const text = textOf(buffer);
    const out: string[] = [];
    const re = new RegExp(CLAUSE_OPEN.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null)
        if (!out.includes(m[1]))
            out.push(m[1]);
    return out;
}
function replaceParagraphText(para: string, text: string): string {
    const pPr = para.match(/<w:pPr\b[\s\S]*?<\/w:pPr>/)?.[0] ?? "";
    const rPr = para.match(/<w:rPr\b[\s\S]*?<\/w:rPr>/)?.[0] ?? "";
    const open = para.match(/^<w:p\b[^>]*>/)?.[0] ?? "<w:p>";
    return `${open}${pPr}<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
}
export function applyClauseBlocks(xml: string, include: string[]): {
    xml: string;
    removed: string[];
} {
    const chosen = new Set(include.map((c) => c.toLowerCase()));
    const paragraphs = xml.match(PARAGRAPH) ?? [];
    if (!paragraphs.length)
        return { xml, removed: [] };
    const removed: string[] = [];
    let out = xml;
    let inside: string | null = null;
    let keeping = true;
    const MARKER = new RegExp(`${CLAUSE_OPEN.source}|${CLAUSE_CLOSE.source}`, "gi");
    const stripMarkers = (para: string) => para.replace(new RegExp(`${CLAUSE_OPEN.source}|${CLAUSE_CLOSE.source}`, "gi"), "");
    for (const para of paragraphs) {
        const plain = xmlToText(para);
        const markers = Array.from(plain.matchAll(MARKER));
        if (!markers.length) {
            if (inside !== null && !keeping)
                out = out.replace(para, "");
            continue;
        }
        let cursor = 0;
        let keptText = "";
        const take = (upTo: number) => {
            const piece = plain.slice(cursor, upTo);
            if (inside === null || keeping)
                keptText += piece;
        };
        for (const m of markers) {
            take(m.index ?? 0);
            cursor = (m.index ?? 0) + m[0].length;
            const open = new RegExp(CLAUSE_OPEN.source, "i").exec(m[0]);
            if (open) {
                inside = open[1].toLowerCase();
                keeping = chosen.has(inside);
                if (!keeping && !removed.includes(inside))
                    removed.push(inside);
            }
            else {
                if (inside === null)
                    throw new Error("This template closes an optional block that was never opened.");
                inside = null;
                keeping = true;
            }
        }
        take(plain.length);
        if (!keptText.trim()) {
            out = out.replace(para, "");
        }
        else if (keptText.replace(/\s+/g, "") === plain.replace(MARKER, "").replace(/\s+/g, "")) {
            out = out.replace(para, stripMarkers(para));
        }
        else {
            out = out.replace(para, replaceParagraphText(para, keptText));
        }
    }
    if (inside !== null) {
        throw new Error(`This template opens the optional block "${inside}" and never closes it.`);
    }
    return { xml: out, removed };
}
