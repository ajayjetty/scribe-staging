/**
 * The check before a document is approved: every blank, what went into it, and where the value came from.
 * Anything missing or untraced is listed first, so a problem cannot be skimmed past.
 * Adapted from the OpenJetty engine (MIT), server/templates/verify.ts. See server/engine/README.md.
 *
 * A value gets into a document in three ways only: it is a typed field on file, it is a line of the
 * signed note, or a signed-in person typed it. Anything else is "untraced" and blocks approval.
 */
export type FilledField = {
  token: string;
  label: string;
  value: string | null;
  from: "record" | "note" | "clinician" | "untraced";
  quote?: string | null;
  field?: string | null;
};

export type CheckRow = {
  token: string;
  label: string;
  value: string | null;
  state: "ok" | "missing" | "untraced";
  said: string;
  field?: string | null;
};

export type Check = { rows: CheckRow[]; problems: number; headline: string; readyToApprove: boolean };

export function checkFilled(fields: FilledField[]): Check {
  const rows: CheckRow[] = fields.map((f) => {
    const base = { token: f.token, label: f.label, field: f.field ?? null };
    if (f.value == null || f.value.trim() === "")
      return { ...base, value: null, state: "missing", said: "Still blank. The document still shows the blank." };
    if (f.from === "untraced")
      return {
        ...base,
        value: f.value,
        state: "untraced",
        said: "Where this came from cannot be shown. Check it or replace it before approval.",
      };
    const said =
      f.from === "record"
        ? "From the record on file"
        : f.from === "clinician"
          ? "Typed by a signed-in person"
          : f.quote
            ? `From the signed note: "${f.quote}"`
            : "From the signed note";
    return { ...base, value: f.value, state: "ok", said };
  });
  const rank = { untraced: 0, missing: 1, ok: 2 } as const;
  rows.sort((a, b) => rank[a.state] - rank[b.state]);
  const problems = rows.filter((r) => r.state !== "ok").length;
  return { rows, problems, headline: headlineFor(rows), readyToApprove: problems === 0 && rows.length > 0 };
}

export const READ_BEFORE_IT_GOES = "A blank written another way would not have been found, so read the document before you approve it.";

function headlineFor(rows: CheckRow[]): string {
  const untraced = rows.filter((r) => r.state === "untraced").length;
  const missing = rows.filter((r) => r.state === "missing").length;
  const ok = rows.filter((r) => r.state === "ok").length;
  if (!rows.length) return "No blanks were found in this template.";
  if (!untraced && !missing)
    return `All ${ok} blank${ok === 1 ? "" : "s"} found in this template ${ok === 1 ? "is" : "are"} filled, each with its source. ${READ_BEFORE_IT_GOES}`;
  const parts: string[] = [];
  if (untraced) parts.push(`${untraced} with no source`);
  if (missing) parts.push(`${missing} still blank`);
  const s = parts.join(", ");
  return `Filled ${ok} blank${ok === 1 ? "" : "s"}. ${s[0].toUpperCase()}${s.slice(1)}. Not ready to approve.`;
}
