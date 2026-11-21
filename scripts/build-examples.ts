/**
 * Writes docs/examples/: one made-up example of each piece of paperwork, produced by running the real
 * flow (draft, sign, fill, approve, suggest codes) on the demo data with the stand-in. A test fails if
 * the files in docs/examples/ differ from what the code produces, so the examples cannot go stale.
 *
 *   npm run build-examples
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { migrate, openPglite } from "../server/db";
import { seedDemo } from "../server/demo/seed";
import { catalog, codeSourceLines, storeSuggestions, suggestionsOf } from "../server/codes";
import { FORMATS, sectionOf, type NoteFormat } from "../server/kinds";
import { standinModel } from "../server/model/standin";
import { getNote, getVisit, signNote, storeDraft, type FullNote, type User } from "../server/notes";
import { approveDocument, createDocument, getDocument, loadContext, plainSourceLines } from "../server/paperwork";
import { inOrg } from "../server/wall";
import { demoRecording } from "../server/demo/recordings";
import { standinTranscriber } from "../server/transcribe";
import { readCaptions, secondsAt, clock } from "../server/transcribe/captions";
import { renameSpeakers } from "../server/speakers";

const FIXED_DAY = "2026-11-20";
const MADE_UP =
  "> Everything on this page is made up for the demo: the organisation, the people, the patient and the visit. It was produced by the stand-in, which is not a model. The clinician reviews and signs every note and approves every document.";
const cell = (v: unknown): string =>
  String(v ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\n/g, "<br>");

function noteMd(full: FullNote): string {
  const f = FORMATS[full.note.format as NoteFormat];
  return f.sections
    .map(
      (s) =>
        `**${s.label}**\n\n| Line of the note | Source | The words it came from |\n|---|---|---|\n${full.items
          .filter((i) => i.section === s.key)
          .map((i) => `| ${cell(i.text)} | ${i.source} | ${cell(i.source_words)} |`)
          .join("\n")}`,
    )
    .join("\n\n");
}

export async function buildExamples(): Promise<Record<string, string>> {
  const db = await openPglite();
  await migrate(db);
  await seedDemo(db);
  await db.q("UPDATE visits SET visit_date = $1", [FIXED_DAY]);
  const model = standinModel();
  const org = (await db.q("SELECT id FROM orgs ORDER BY id"))[0].id as number;
  const u = async (role: string): Promise<User> => {
    const r = (await db.q("SELECT id, org_id, email, name, role, credentials FROM users WHERE org_id = $1 AND role = $2", [org, role]))[0];
    return { id: r.id, orgId: r.org_id, email: r.email, name: r.name, role: r.role, credentials: r.credentials };
  };
  const clinician = await u("clinician"),
    staff = await u("staff");
  const today = new Date().toISOString().slice(0, 10),
    utcToday = (await db.q("SELECT current_date::text AS d, (now() at time zone 'utc')::date::text AS u"))[0];
  const fix = (s: string): string => s.split(today).join(FIXED_DAY).split(utcToday.d).join(FIXED_DAY).split(utcToday.u).join(FIXED_DAY);

  async function signed(reason: string): Promise<number> {
    const visit = await inOrg(db, org, async (q) =>
      getVisit(q, (await q("SELECT id FROM visits WHERE reason ILIKE $1", [`%${reason}%`]))[0].id),
    );
    const draft = await model.draft(visit.transcript, "soap");
    const { noteId } = await inOrg(db, org, (q) => storeDraft(q, clinician, visit, "soap", draft, model.name));
    await inOrg(db, org, (q) => signNote(q, clinician, noteId, true));
    return noteId;
  }
  async function letter(noteId: number, kind: string, title: string, intro: string): Promise<string> {
    const ctx0 = await inOrg(db, org, (q) => loadContext(q, noteId));
    const plain = await model.plain(plainSourceLines(ctx0.full));
    const id = await inOrg(db, org, async (q) => {
      const tid = (await q("SELECT id FROM form_templates WHERE kind = $1", [kind]))[0].id;
      return createDocument(q, staff, { ...(await loadContext(q, noteId)), plain }, tid);
    });
    await inOrg(db, org, (q) => approveDocument(q, clinician, id, true));
    const d = await inOrg(db, org, (q) => getDocument(q, id));
    return fix(
      `# Example: ${title}\n\n${MADE_UP}\n\n${intro}\n\n## The document\n\n\`\`\`text\n${d.text}\n\`\`\`\n\n## Every blank and where its value came from\n\n${d.check.headline}\n\n| Blank | Value | Source | Where from |\n|---|---|---|---|\n${d.fields
        .map(
          (f) =>
            `| \`${f.token}\` | ${cell(f.value)} | ${f.source} | ${f.source === "record" ? `\`${f.source_ref}\`` : cell(f.source_words)} |`,
        )
        .join("\n")}\n\nStatus: ${d.doc.status}, by ${d.doc.approved_by_name}. Only an approved document can be downloaded.\n`,
    );
  }
  async function codes(noteId: number): Promise<string> {
    const full = await inOrg(db, org, (q) => getNote(q, noteId));
    const picks = await model.codes(
      codeSourceLines(full).map((l) => l.text),
      catalog(),
    );
    await inOrg(db, org, (q) => storeSuggestions(q, staff, full, picks));
    const rows = await inOrg(db, org, (q) => suggestionsOf(q, noteId));
    return `| Suggested code | Description | Words of the signed note it came from | The whole line | State |\n|---|---|---|---|---|\n${rows.map((c) => `| ${c.code} | ${cell(c.description)} | "${cell(c.source_words)}" | ${cell(c.line_text)} | ${c.state} |`).join("\n")}`;
  }

  const knee = await signed("knee"),
    chronic = await signed("Diabetes"),
    throat = await signed("Sore throat");
  const out: Record<string, string> = {};
  const kneeNote = await inOrg(db, org, (q) => getNote(q, knee));
  const kneeVisit = await inOrg(db, org, (q) => getVisit(q, kneeNote.note.visit_id));
  out["signed-note.md"] =
    `# Example: a signed SOAP note\n\n${MADE_UP}\n\n## The transcript that was pasted in\n\n\`\`\`text\n${kneeVisit.transcript}\n\`\`\`\n\n## The note, with the source of every line\n\n${noteMd(kneeNote)}\n\nSigned by ${kneeNote.note.signed_by_name}, ${kneeNote.note.signed_by_credentials}. A signed note cannot be changed; a correction is a new version.\n`;
  out["referral-letter.md"] = await letter(
    knee,
    "referral_letter",
    "referral letter",
    "Made from the signed note of a made-up knee visit, in which the clinician said they would refer the patient to orthopedics. Filled by code from typed fields and the signed note, with no model call.",
  );
  out["prior-authorization-letter.md"] = await letter(
    knee,
    "prior_authorization_letter",
    "prior-authorization letter",
    "Made from the same signed note. The clinician said an MRI would need prior authorization from the insurer; that sentence is where the requested service comes from.",
  );
  out["patient-visit-summary.md"] = await letter(
    chronic,
    "patient_summary",
    "visit summary for the patient",
    "Made from the signed note of a made-up diabetes and blood pressure follow up. In stand-in mode the summary lines are the note's own lines. With a real model they are rewritten in plain words, and each rewritten sentence must point at words of the signed note or the blank is marked and blocks approval.",
  );
  out["billing-code-suggestions.md"] =
    `# Example: suggested billing codes\n\n${MADE_UP}\n\nThese are suggestions only, from a short starter list of ICD-10-CM codes. A person who is qualified to code accepts or rejects each one. A suggestion is kept only when its code is in the list and its words really are in the signed note's assessment.\n\n## Diabetes and blood pressure follow up\n\n${await codes(chronic)}\n\n## Right knee pain\n\n${await codes(knee)}\n\n## Sore throat\n\n${await codes(throat)}\n`;
  // One made-up visit in each specialty format: the same lines, placed in that format's sections.
  const SPECIALTY: Array<[NoteFormat, string]> = [
    ["primary_care", "Diabetes"],
    ["behavioral_health", "Sore throat"],
    ["orthopedics", "knee"],
    ["pediatrics", "Sore throat"],
    ["physical_therapy", "knee"],
  ];
  let formats = `# Example: specialty note formats\n\n${MADE_UP}\n\nEach format has its own section names. The demo conversations are general visits, so some pairings below only show the layout: a sore-throat visit is not a behavioural health session. A format changes where lines are placed and what the sections are called. It never changes the rule that every line shows its source.\n`;
  for (const [format, reason] of SPECIALTY) {
    const visit = await inOrg(db, org, async (q) =>
      getVisit(q, (await q("SELECT id FROM visits WHERE reason ILIKE $1", [`%${reason}%`]))[0].id),
    );
    const draft = await model.draft(visit.transcript, format);
    formats += `\n## ${FORMATS[format].label}\n\nFrom the made-up visit: ${visit.reason}.\n\n${FORMATS[format].sections
      .map(
        (s) =>
          `**${s.label}**\n\n${draft.items
            .filter((i) => sectionOf(format, i.section)?.key === s.key)
            .map((i) => `- ${i.text}`)
            .join("\n")}`,
      )
      .join("\n\n")}\n`;
  }
  out["note-formats.md"] = formats;

  // The other kinds of document, each filled from a signed made-up note. Blanks no field can fill are left for a person.
  let more = `# Example: more kinds of document\n\n${MADE_UP}\n\nEach is a default Word template filled from a signed note. A blank that no field on file can fill is left standing, listed first, and blocks approval until a person types it: these examples show the documents before that step.\n`;
  for (const [kind, note] of [
    ["work_or_school_note", throat],
    ["results_letter", chronic],
    ["equipment_order", knee],
    ["lab_requisition", chronic],
    ["records_request", knee],
  ] as const) {
    const id = await inOrg(db, org, async (q) =>
      createDocument(q, staff, await loadContext(q, note), (await q("SELECT id FROM form_templates WHERE kind = $1", [kind]))[0].id),
    );
    const d = await inOrg(db, org, (q) => getDocument(q, id));
    const byHand = d.check.rows.filter((r) => r.state === "missing").map((r) => `\`${r.token}\``);
    more += fix(
      `\n## ${d.doc.title}\n\n\`\`\`text\n${d.text}\n\`\`\`\n\n${d.check.headline}\n\n${byHand.length ? `Left for a person to type: ${byHand.join(", ")}.` : "Nothing is left for a person to type."}\n`,
    );
  }
  out["more-documents.md"] = more;

  // From audio: a made-up demo recording through the stand-in transcriber, and a made-up caption file with times.
  const tr = standinTranscriber();
  const heard = await tr.transcribe(demoRecording("asthmaCheck"), "asthmaCheck.wav");
  const audioDraft = await model.draft(heard.text, "progress");
  const captions =
    "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Speaker 1>What brings you in today?\n\n00:00:05.500 --> 00:00:09.000\n<v Speaker 2>My ankle has hurt since Tuesday after a fall.\n\n00:01:12.000 --> 00:01:20.000\n<v Speaker 1>Your blood pressure is 118 over 76. I think this is a sprain.\n\n00:02:03.250 --> 00:02:08.000\n<v Speaker 1>Let us follow up in two weeks.\n";
  const timed = readCaptions(captions);
  const named = renameSpeakers(timed.text, { "Speaker 1": "Clinician", "Speaker 2": "Patient" });
  const marks = named.moved(timed.marks);
  out["from-audio.md"] =
    `# Example: from a recording to a note\n\n${MADE_UP}\n\n## 1. A recording, through a transcriber\n\nThe made-up demo recording \`asthmaCheck.wav\` is one second of a plain tone, not speech. It was given to: **${tr.name}**, which knows the demo recordings and hands back that demo visit's made-up transcript. A real transcriber (any server with the OpenAI audio API, including one on your own network) takes its place by a setting. No real transcriber has been run by the builders.\n\nThe transcript that came back (${heard.text.split("\n").length} lines), first three lines:\n\n\`\`\`text\n${heard.text.split("\n").slice(0, 3).join("\n")}\n\`\`\`\n\nFrom here it is an ordinary visit. Drafted as a Progress note, ${audioDraft.items.length} lines, each found in the transcript:\n\n${audioDraft.items.map((i) => `- ${i.text}`).join("\n")}\n\n## 2. A telehealth caption file, with times and speakers\n\nA made-up caption file (.vtt) as a video call would save it:\n\n\`\`\`text\n${captions.trim()}\n\`\`\`\n\nRead into a transcript with one line per caption. The file calls the speakers "Speaker 1" and "Speaker 2"; a person names them before drafting, and only the labels change:\n\n\`\`\`text\n${named.text}\n\`\`\`\n\nThe stand-in has no recording for this made-up call, so it drafts nothing from it: that needs a model. What the caption file already gives, before any model, is the time each line was said:\n\n| Said at | Line of the transcript |\n|---|---|\n${named.text
      .split("\n")
      .map((line) => `| ${clock(secondsAt(marks, named.text.indexOf(line))!)} | ${cell(line)} |`)
      .join(
        "\n",
      )}\n\nA note line drafted from this transcript carries the time of the words it points at. When the recording itself is kept, clicking a line plays it from that time.\n`;
  await db.close();
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  mkdirSync("docs/examples", { recursive: true });
  for (const [name, text] of Object.entries(await buildExamples())) writeFileSync(`docs/examples/${name}`, text);
  console.log("wrote docs/examples/");
}
