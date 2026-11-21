/**
 * Reading the tracked changes of a Word file from its own markup.
 * Copied from the OpenJetty engine (MIT). See server/engine/README.md.
 */
import PizZip from "pizzip";
export type TrackedChange = {
    n: number;
    struck: string;
    added: string;
    author: string | null;
    on: string | null;
    context: string;
};
export const CHANGES_HEADING = "# Tracked changes in this file";
const decode = (s: string) => s
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, "&");
const attr = (attrs: string, name: string): string | null => {
    const m = new RegExp(`\\bw:${name}="([^"]*)"`).exec(attrs);
    return m ? decode(m[1]) : null;
};
const textOf = (xml: string): string => {
    let out = "";
    for (const m of Array.from(xml.matchAll(/<w:(t|delText)(?:\s[^>]*)?>([^<]*)<\/w:\1>|<w:tab\/>|<w:br\/>/g)))
        out += m[2] !== undefined ? decode(m[2]) : " ";
    return out;
};
export function changesInXml(xml: string): TrackedChange[] {
    const out: TrackedChange[] = [];
    xml = xml.replace(/<w:(ins|del|moveFrom|moveTo)\b[^>]*\/>/g, "");
    for (const p of Array.from(xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g))) {
        type Seg = {
            kind: "plain" | "ins" | "del";
            text: string;
            author: string | null;
            on: string | null;
        };
        const segs: Seg[] = [];
        for (const m of Array.from(p[0].matchAll(/<w:(ins|del|moveFrom|moveTo)\b([^>]*)>([\s\S]*?)<\/w:\1>|<w:(t)(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g))) {
            if (m[1]) {
                const kind = m[1] === "ins" || m[1] === "moveTo" ? "ins" : "del";
                segs.push({ kind, text: textOf(m[3]), author: attr(m[2], "author"), on: (attr(m[2], "date") ?? "").slice(0, 10) || null });
            }
            else
                segs.push({ kind: "plain", text: m[5] !== undefined ? decode(m[5]) : " ", author: null, on: null });
        }
        if (!segs.some((s) => s.kind !== "plain" && s.text.trim()))
            continue;
        const final = segs.filter((s) => s.kind !== "del").map((s) => s.text).join("").replace(/\s+/g, " ").trim();
        const original = segs.filter((s) => s.kind !== "ins").map((s) => s.text).join("").replace(/\s+/g, " ").trim();
        let cur: {
            struck: string;
            added: string;
            author: string | null;
            on: string | null;
        } | null = null;
        const close = () => {
            if (cur && (cur.struck.trim() || cur.added.trim())) {
                const context = (cur.added.trim() ? final : original);
                out.push({ n: out.length + 1, struck: cur.struck.trim(), added: cur.added.trim(), author: cur.author, on: cur.on, context });
            }
            cur = null;
        };
        for (const s of segs) {
            if (s.kind === "plain") {
                if (s.text.trim())
                    close();
                continue;
            }
            cur ??= { struck: "", added: "", author: s.author, on: s.on };
            if (s.kind === "del")
                cur.struck += s.text;
            else
                cur.added += s.text;
        }
        close();
    }
    return out;
}
export function trackedChanges(buffer: Buffer): TrackedChange[] {
    try {
        const xml = new PizZip(buffer).file("word/document.xml")?.asText();
        return xml ? changesInXml(xml) : [];
    }
    catch {
        return [];
    }
}
const q = (s: string) => `"${s.replace(/"/g, "\u201d")}"`;
const day = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : null);
export function changeLine(c: TrackedChange): string {
    const what = c.struck && c.added ? `replaced ${q(c.struck)} with ${q(c.added)}` : c.added ? `added ${q(c.added)}` : `struck ${q(c.struck)}`;
    const who = `${c.author ? `by ${c.author.replace(/[()]/g, "")}` : "no name recorded"}${c.on ? ` on ${day(c.on)}` : ""}`;
    return `- ${c.n}. ${what} (${who}), in: ${q(c.context)}`;
}
export function changesSection(changes: TrackedChange[]): string {
    if (!changes.length)
        return "";
    return [`${CHANGES_HEADING} (${changes.length}): what was struck and what was added, with who and when, as the file records them.`, ...changes.map(changeLine)].join("\n");
}
const LINE = /^- (\d+)\. (?:replaced "([^"]*)" with "([^"]*)"|added "([^"]*)"|struck "([^"]*)") \((?:by ([^()]*?)|no name recorded)(?: on ([A-Z][a-z]+ \d{1,2}, \d{4}))?\), in: "([^"]*)"$/;
export function changesFromText(text: string): TrackedChange[] {
    const at = text.lastIndexOf(CHANGES_HEADING);
    if (at < 0)
        return [];
    const out: TrackedChange[] = [];
    for (const line of text.slice(at).split("\n").slice(1)) {
        const m = LINE.exec(line.trim());
        if (!m)
            continue;
        out.push({ n: Number(m[1]), struck: m[2] ?? m[5] ?? "", added: m[3] ?? m[4] ?? "", author: m[6] ?? null, on: m[7] ?? null, context: m[8] });
    }
    return out;
}
