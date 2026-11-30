/** The pages. Each takes plain data and returns HTML; nothing here touches the database. */
import type { Row } from "../db";
import { APPROVALS } from "../approvals";
import { formatOf, FORMATS, KINDS, NOTE_FORMATS, PARTS, VISIT_TYPES, type Field } from "../kinds";
import { FACT_KINDS, NOT_INTACT, sayMedication, type Change, type FactKind, type FullNote, type User } from "../notes";
import { unusedClinicianSentences } from "../provenance";
import { speakersOf } from "../speakers";
import { clock, secondsAt } from "../transcribe/captions";
import { FIELDS, sayVital, TEMPLATE_KIND_LABEL, TEMPLATE_KINDS, type FullDocument } from "../paperwork";
import { csrfField, esc, option, SAFETY_LINE, words, type Html } from "./layout";

const tag = (kind: string, label?: string): Html => `<span class="tag ${esc(kind)}">${esc(label ?? words(kind))}</span>`;
const day = (v: unknown): string => String(v ?? "").slice(0, 10);
const when = (v: unknown): string =>
  String(v ?? "")
    .slice(0, 16)
    .replace("T", " ");

export function loginPage(demo: boolean, demoUsers: Array<{ email: string; role: string; org: string }>, demoPassword: string): Html {
  return `<div class="card" style="max-width:440px;margin:30px auto"><h1>Sign in</h1>
  <form method="post" action="/login"><label>Email</label><input aria-label="Email" name="email" type="email" required autofocus style="width:100%">
  <label>Password</label><input aria-label="Password" name="password" type="password" required style="width:100%"><p><button>Sign in</button></p></form></div>
  ${
    demo
      ? `<div class="card" style="max-width:640px;margin:0 auto"><h2>Demo sign-ins</h2><p class="muted">This server is in demo mode. Every organisation, person and patient is made up. The password for all demo sign-ins is <code>${esc(demoPassword)}</code>.</p>
  <table class="stack"><tr><th>Email</th><th>Role</th><th>Organisation</th></tr>${demoUsers.map((u) => `<tr><td><code>${esc(u.email)}</code></td><td>${esc(u.role)}</td><td>${esc(u.org)}</td></tr>`).join("")}</table></div>`
      : ""
  }`;
}

export function visitsPage(visits: Row[], user: User): Html {
  return `<div class="row" style="justify-content:space-between"><h1>Visits</h1>${user.role !== "admin" ? `<a class="btn" href="/visits/new">New visit</a>` : ""}</div>
  <div class="card"><table class="stack"><tr><th>Date</th><th>Patient</th><th>Reason</th><th>Clinician</th><th>Note</th></tr>
  ${
    visits
      .map(
        (
          v,
        ) => `<tr><td>${esc(day(v.visit_date))}</td><td><a href="/patients/${v.patient_id}">${esc(v.given_name)} ${esc(v.family_name)}</a></td>
    <td><a href="/visits/${v.id}">${esc(v.reason || words(v.visit_type))}</a></td><td>${esc(v.clinician_name)}</td>
    <td>${v.note_status ? tag(v.note_status, `${words(v.note_status)} v${v.note_version}`) : `<span class="muted">not drafted</span>`}</td></tr>`,
      )
      .join("") || `<tr><td colspan="5" class="muted">No visits yet.</td></tr>`
  }
  </table></div>${visits.length >= 200 ? `<p class="muted">Showing the newest 200 visits. Older visits are reached from each patient's page.</p>` : ""}`;
}

/** Inputs for a kind's fields. `row` is a stored record (keyed by column), to fill the inputs with what is on file. */
function kindInputs(fields: Record<string, Field>, skip: string[] = [], row: Row = {}): Html {
  return Object.entries(fields)
    .filter(([n]) => !skip.includes(n))
    .map(([name, f]) => {
      const raw = row[f.column];
      const v = raw == null ? "" : f.type === "date" ? String(raw).slice(0, 10) : f.type === "number" ? String(Number(raw)) : String(raw);
      const input =
        f.type === "choice"
          ? `<select name="${name}" aria-label="${esc(f.label)}">${f.required ? "" : option("", "not stated")}${f.of.map((o) => option(o, words(o), o === v)).join("")}</select>`
          : `<input name="${name}" aria-label="${esc(f.label)}" value="${esc(v)}" ${f.type === "date" ? `type="date"` : f.type === "number" || f.type === "integer" ? `type="number" step="any"` : ""} ${f.required ? "required" : ""}>`;
      return `<div><label>${esc(f.label)}${f.required ? "" : " (optional)"}</label>${input}</div>`;
    })
    .join("");
}

export function patientsPage(patients: Row[], csrf: string): Html {
  return `<h1>Patients</h1><div class="card"><table class="stack"><tr><th>Record number</th><th>Name</th><th>Date of birth</th><th>Insurer</th></tr>
  ${patients.map((p) => `<tr><td>${esc(p.record_number)}</td><td><a href="/patients/${p.id}">${esc(p.given_name)} ${esc(p.family_name)}</a></td><td>${esc(day(p.date_of_birth))}</td><td>${esc(p.insurer_name)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">No patients yet.</td></tr>`}
  </table></div>${patients.length >= 500 ? `<p class="muted">Showing the first 500 patients by name. There are more; a search is not built yet.</p>` : ""}
  <div class="card"><h2>Add a patient</h2><form method="post" action="/patients">${csrfField(csrf)}<div class="grid">${kindInputs(KINDS.patient.fields)}</div><p><button>Add patient</button></p></form></div>`;
}

export function patientPage(p: Row, visits: Row[], user: User, csrf: string): Html {
  return `<h1>${esc(p.given_name)} ${esc(p.family_name)}</h1>
  <div class="card"><div class="grid">${Object.values(KINDS.patient.fields)
    .map(
      (f) =>
        `<div><div class="muted">${esc(f.label)}</div>${esc(f.type === "date" ? day(p[f.column]) : words(p[f.column])) || `<span class="muted">not stated</span>`}</div>`,
    )
    .join("")}</div>
  ${user.role !== "admin" ? `<details style="margin-top:10px"><summary>Edit details</summary><form method="post" action="/patients/${p.id}">${csrfField(csrf)}<div class="grid">${kindInputs(KINDS.patient.fields, [], p)}</div><p><button class="quiet">Save details</button></p></form></details>` : ""}</div>
  <div class="row" style="justify-content:space-between"><h2>Visits</h2><a class="btn" href="/visits/new?patient=${p.id}">New visit</a></div>
  <div class="card"><table class="stack">${visits.map((v) => `<tr><td>${esc(day(v.visit_date))}</td><td><a href="/visits/${v.id}">${esc(v.reason || words(v.visit_type))}</a></td></tr>`).join("") || `<tr><td class="muted">No visits yet.</td></tr>`}</table></div>`;
}

export function newVisitPage(
  patients: Row[],
  clinicians: Row[],
  user: User,
  csrf: string,
  patientId: number | undefined,
  audio: { demo: boolean; keep: boolean; consent: string; transcriber: string; keys: string[]; waiting: number },
): Html {
  const today = new Date().toISOString().slice(0, 10);
  return `<h1>New visit</h1><div class="card"><form method="post" action="/visits" enctype="multipart/form-data">${csrfField(csrf)}
  <div class="grid"><div><label>Patient</label><select aria-label="Patient" name="patientId" required>${patients.map((p) => option(String(p.id), `${p.given_name} ${p.family_name} (${p.record_number})`, p.id === patientId)).join("")}</select></div>
  <div><label>Clinician</label><select aria-label="Clinician" name="clinicianId" required>${clinicians.map((c) => option(String(c.id), c.name, c.id === user.id)).join("")}</select></div>
  <div><label>Visit date</label><input aria-label="Visit date" type="date" name="visitDate" value="${today}" required></div>
  <div><label>Visit type</label><select aria-label="Visit type" name="visitType">${VISIT_TYPES.map((t) => option(t, words(t))).join("")}</select></div>
  <div><label>Reason for visit (optional)</label><input aria-label="Reason for visit (optional)" name="reason"></div>
  <div><label>What the words are</label><select aria-label="What the words are" name="transcriptKind">${option("conversation", "The visit: a conversation")}${option("dictation", "Dictation: the clinician speaking the note")}</select></div></div>
  <label>Transcript: type or paste it here</label><textarea aria-label="Transcript: type or paste it here" name="transcript" rows="14" placeholder="Clinician: ...&#10;Patient: ..."></textarea>
  <div id="recorder" class="recorder" data-recording="idle"><b>Record the visit here</b>
    <p class="muted" style="margin:4px 0">${esc(audio.consent)}</p>
    <div class="row"><span data-state>Not recording</span> <span data-clock>0:00</span>
    <button type="button" data-do="start">Start recording</button><button type="button" class="quiet" data-do="pause" hidden>Pause</button><button type="button" class="quiet" data-do="resume" hidden>Resume</button>
    <button type="button" data-do="stop" hidden>Stop</button><button type="button" class="quiet" data-do="discard" hidden>Discard</button></div>
    <p class="muted" style="margin:4px 0">The recording stays in this browser until you save the visit. Leaving the page while recording loses it.</p></div>
  <label>Or upload a transcript file (.txt, .docx, .pdf, or captions as .vtt or .srt) or a recording of the visit (.wav, .mp3, .m4a, .webm)</label><input aria-label="Or upload a transcript file (.txt, .docx, .pdf, or captions as .vtt or .srt) or a recording of the visit (.wav, .mp3, .m4a, .webm)" type="file" name="file" accept=".txt,.md,.docx,.pdf,.vtt,.srt,.wav,.mp3,.m4a,.mp4,.webm,.ogg,.flac,audio/*">
  <p class="muted">A recording is turned into a transcript by: <b>${esc(audio.transcriber)}</b>. ${audio.keep ? "This server keeps the recording beside the visit." : "The recording is not kept once its transcript is saved."} ${audio.waiting ? ` ${audio.waiting} recording${audio.waiting === 1 ? " is" : "s are"} being transcribed now; yours will wait its turn.` : ""}</p>
  ${audio.demo ? `<p class="muted">Demo recordings to try (a plain tone each, not speech; the stand-in hands back that demo visit's made-up transcript): ${audio.keys.map((k) => `<a href="/demo/recordings/${k}.wav">${k}</a>`).join(", ")}.</p>` : ""}
  <p><button>Save visit</button></p></form></div><script src="/record.js"></script>`;
}

function sourceLine(i: Row): Html {
  if (i.source === "transcript") return `${tag("transcript", "from the transcript")} <q>${esc(i.source_words)}</q>`;
  if (i.source === "clinician")
    return `${tag("clinician", "clinician")} ${i.edited_by_name ? `typed or edited by ${esc(i.edited_by_name)} ${esc(when(i.edited_at))}` : "typed by a clinician"}${i.source_words ? `. Before the edit, from the transcript: <q>${esc(i.source_words)}</q>` : ""}`;
  if (i.source === "record") return `${tag("record", "from the record")}`;
  return `${tag("untraced", "not found in the transcript")} ${i.source_words ? `The model gave these words as its source, and they are not in the transcript: <q>${esc(i.source_words)}</q>` : "The model gave no source words."}`;
}

const sayFact: Record<FactKind, (r: Row) => string> = {
  medication: sayMedication,
  vital: sayVital,
  problem: (r) => r.description,
  planItem: (r) => `${words(r.kind)}: ${r.description}${r.target ? ` (${r.target})` : ""}`,
};

export function visitPage(a: {
  removed: Array<{ what: string; id: number; says: string; by: string | null; at: string }>;
  calledFor: Array<{ label: string; why: string }>;
  hasRecording: boolean;
  customFormats: Row[];
  visit: Row;
  full: FullNote | null;
  versions: Row[];
  documents: Row[];
  templates: Row[];
  recipients: Row[];
  codes: Row[];
  clinicians: Row[];
  user: User;
  csrf: string;
}): Html {
  const { visit, full, user, csrf } = a;
  const isClinician = user.role === "clinician";
  const draft = full?.note.status === "draft";
  const editable = draft && isClinician;
  const head = `<h1>${esc(visit.given_name)} ${esc(visit.family_name)} <span class="muted">· ${esc(day(visit.visit_date))} · ${esc(visit.reason || words(visit.visit_type))}</span></h1>`;

  const draftForm =
    isClinician && (!full || draft)
      ? `<form method="post" action="/visits/${visit.id}/draft" class="row">${csrfField(csrf)}
    <label style="margin:0">Format</label><select aria-label="Format" name="format">${NOTE_FORMATS.map((f) => option(f, FORMATS[f].label, f === full?.note.format)).join("")}${a.customFormats.map((c) => option(`custom:${c.id}`, `${c.label} (yours)`, `custom:${c.id}` === full?.note.format)).join("")}</select>
    <button class="${full ? "quiet" : ""}">${full ? "Draft again (replaces this draft)" : "Draft the note"}</button></form>`
      : "";

  let noteHtml = `<div class="card"><h2>Note</h2><p class="muted">No note has been drafted for this visit yet.${isClinician ? "" : " A clinician drafts and signs the note."}</p>${draftForm}</div>`;
  if (full) {
    const f = formatOf(full.note);
    const said = (i: Row): number | null => (i.source === "transcript" ? secondsAt(visit.transcript_marks, i.source_start) : null);
    const span = (i: Row): string =>
      i.source === "transcript"
        ? ` data-start="${i.source_start}" data-end="${i.source_end}" data-seconds="${said(i) ?? ""}" title="Show these words in the transcript" style="cursor:pointer"`
        : "";
    const sections = f.sections
      .map((s) => {
        const items = full.items.filter((i) => i.section === s.key);
        return `<h3>${esc(s.label)} ${editable ? `<form class="inline" method="post" action="/notes/${full.note.id}/sections/${s.key}/redraft">${csrfField(csrf)}<button class="small quiet" title="Replaces the lines of this section only">Draft this section again</button></form>` : ""}</h3>${
          items
            .map(
              (i) => `<div class="item ${i.source === "untraced" ? "untraced" : ""}">
        ${
          editable
            ? `<form method="post" action="/items/${i.id}">${csrfField(csrf)}<textarea name="text" rows="2" aria-label="A line of the note, under ${esc(s.label)}">${esc(i.text)}</textarea>
          <div class="row"><button class="small quiet">Save edit</button><button class="small quiet" formaction="/items/${i.id}/remove">Remove</button></div></form>`
            : `<div${span(i)}>${esc(i.text)}</div>`
        }
        <div class="src"${span(i)}>${sourceLine(i)}${said(i) != null ? ` <span class="tag">at ${clock(said(i)!)}</span>` : ""}</div></div>`,
            )
            .join("") || `<p class="muted">Nothing was said for this section.</p>`
        }
        ${editable ? `<form method="post" action="/notes/${full.note.id}/items" class="row">${csrfField(csrf)}<input type="hidden" name="section" value="${s.key}"><input name="text" placeholder="Add a line to ${esc(s.label)}" style="flex:1"><button class="small quiet">Add</button></form>` : ""}`;
      })
      .join("");
    const facts = FACT_KINDS.map(
      (k) => `<h3>${esc(KINDS[k].label)}s</h3>
      ${
        full.facts[k]
          .map(
            (
              r,
            ) => `<div class="item ${r.source === "untraced" ? "untraced" : ""}"><div class="row"><span${r.source === "transcript" ? ` data-start="${r.source_start}" data-end="${r.source_end}" style="cursor:pointer"` : ""}>${esc(sayFact[k](r))}</span>
        ${editable ? `<form class="inline" method="post" action="/facts/${k}/${r.id}/remove">${csrfField(csrf)}<button class="small quiet">Remove</button></form>` : ""}</div>
        ${editable ? `<details><summary>Edit</summary><form method="post" action="/facts/${k}/${r.id}">${csrfField(csrf)}<div class="grid">${kindInputs(KINDS[k].fields, [], r)}</div><p><button class="small quiet">Save</button></p></form></details>` : ""}
        ${r.new_as_said ? `<div class="src">New dose, in the words said: <q>${esc(r.new_as_said)}</q></div>` : ""}<div class="src">${r.source === "transcript" ? `${tag("transcript", "from the transcript")} <q>${esc(r.as_said)}</q>` : r.source === "untraced" ? `${tag("untraced", "not found in the transcript")} <q>${esc(r.as_said)}</q>` : tag("clinician", "typed by a clinician")}</div></div>`,
          )
          .join("") || `<p class="muted">None stated.</p>`
      }
      ${editable ? `<details><summary>Add a ${esc(KINDS[k].label.toLowerCase())}</summary><form method="post" action="/notes/${full.note.id}/facts/${k}">${csrfField(csrf)}<div class="grid">${kindInputs(KINDS[k].fields)}</div><p><button class="small quiet">Add</button></p></form></details>` : ""}`,
    ).join("");

    const usedSpans = [...full.items, ...FACT_KINDS.flatMap((k) => full.facts[k])]
      .filter((r) => r.source === "transcript")
      .map((r) => ({ start: r.source_start as number, end: r.source_end as number }));
    const unused = draft ? unusedClinicianSentences(visit.transcript, usedSpans, visit.clinician_label) : [];
    const unusedBox = unused.length
      ? `<div class="card"><h2 style="margin-top:0">Said by the clinician and not used in the note</h2><p class="muted">For you to glance over before signing. Nothing here was added to the note. Click one to see it in the transcript.</p>
      ${unused.map((u) => `<div class="item" data-start="${u.start}" data-end="${u.end}" style="cursor:pointer">${esc(u.text)}</div>`).join("")}</div>`
      : "";
    const removedBox =
      editable && a.removed.length
        ? `<details style="margin-top:14px"><summary>Removed from this draft (${a.removed.length}). Nothing is deleted: each can be put back.</summary>
      ${a.removed.map((r) => `<div class="item"><div class="row"><span style="text-decoration:line-through">${esc(r.says)}</span><form class="inline" method="post" action="/restore/${esc(r.what)}/${r.id}">${csrfField(csrf)}<button class="small quiet">Put back</button></form></div><div class="src">removed ${r.by ? `by ${esc(r.by)} ` : ""}${esc(when(r.at))}</div></div>`).join("")}</details>`
        : "";
    const signBox = draft
      ? isClinician
        ? `<div class="signbox"><h2 style="margin-top:0">Sign</h2>
      ${full.untraced ? `<p class="flash bad">${full.untraced} line${full.untraced === 1 ? " is" : "s are"} marked "not found in the transcript". Edit or remove ${full.untraced === 1 ? "it" : "them"} before signing.</p>` : ""}
      <form method="post" action="/notes/${full.note.id}/sign">${csrfField(csrf)}<label style="color:var(--ink)"><input type="checkbox" name="yes" value="1" required> ${esc(APPROVALS.sign_note.says)}</label>
      <p><button ${full.untraced ? "disabled" : ""}>Sign note as ${esc(user.name)}</button></p></form>
      <p class="muted">Nothing is final until you sign. A signed note cannot be changed; a correction is a new version that you sign again.</p></div>`
        : `<p class="muted">This note is a draft. A clinician must review and sign it before any paperwork can be made.</p>`
      : "";
    const signed =
      full.note.status !== "draft"
        ? `${full.intact ? "" : `<p class="flash bad">${esc(NOT_INTACT)}</p>`}<p>${tag(full.note.status)} Signed by <b>${esc(full.note.signed_by_name)}${full.note.signed_by_credentials ? `, ${esc(full.note.signed_by_credentials)}` : ""}</b> on ${esc(when(full.note.signed_at))}.
      <a class="btn quiet" style="padding:2px 8px;font-size:12px" href="/notes/${full.note.id}/print" target="_blank" rel="noopener">Print view</a>
      <a class="btn quiet" style="padding:2px 8px;font-size:12px" href="/notes/${full.note.id}/changes">What changed before signing</a>
      ${full.note.status === "signed" && user.role !== "admin" ? `<a class="btn quiet" style="padding:2px 8px;font-size:12px" href="/notes/${full.note.id}/download">Download as Word</a>` : ""}
      ${full.note.status === "signed" && isClinician ? `<form class="inline" method="post" action="/notes/${full.note.id}/amend">${csrfField(csrf)}<button class="small quiet">Make a correction (new version)</button></form>` : ""}</p>`
        : "";

    noteHtml = `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(f.label)} note <span class="muted">version ${full.note.version}</span> ${tag(full.note.status)}</h2>${draftForm}</div>
      <p class="muted">Drafted by: ${esc(full.note.drafted_by)}. Click a line to see its words in the transcript.${draft ? ` <a href="/notes/${full.note.id}/changes">What you have changed so far</a>` : ""}</p>${signed}${sections}<h2>Typed facts</h2>${facts}${removedBox}</div>${unusedBox}${signBox}`;
  }

  const versions =
    a.versions.length > 1
      ? `<div class="card"><h2>Versions</h2>${a.versions.map((v) => `<div><a href="/visits/${visit.id}?note=${v.id}">Version ${v.version}</a> ${tag(v.status)} ${esc(when(v.signed_at))}</div>`).join("")}</div>`
      : "";

  const paperwork =
    full?.note.status === "signed"
      ? `<div class="card"><h2>Paperwork from this signed note</h2>
    <table class="stack">${a.documents.map((d) => `<tr><td><a href="/documents/${d.id}">${esc(d.title)}</a></td><td>${tag(d.status)}</td><td class="muted">made ${esc(when(d.created_at))}</td></tr>`).join("") || `<tr><td class="muted">No documents yet.</td></tr>`}</table>
    ${
      a.calledFor.length
        ? `<div class="item"><b>This note calls for:</b> ${a.calledFor.map((c) => `${esc(c.label)} <span class="muted">(${c.why === "every signed visit" ? "every signed visit" : `the clinician said: "${esc(c.why)}"`})</span>`).join("; ")}.
      <form class="inline" method="post" action="/notes/${full.note.id}/documents/all">${csrfField(csrf)}<button class="small">Fill all of these</button></form></div>`
        : ""
    }
    <form method="post" action="/notes/${full.note.id}/documents" class="row" style="margin-top:10px">${csrfField(csrf)}<select name="templateId" aria-label="Document to fill">${a.templates.map((t) => option(String(t.id), t.name)).join("")}</select>${a.recipients.length ? `<select name="recipientId" aria-label="Who it goes to">${option("", "no recipient")}${a.recipients.map((r) => option(String(r.id), r.specialty ? `${r.name} (${r.specialty})` : r.name)).join("")}</select>` : ""}<button>Fill this document</button></form>
    <h2>Suggested billing codes</h2><p class="muted">Suggestions only, from a short starter list of ICD-10-CM codes. A person who is qualified to code decides. Each shows the words of the signed note it came from.</p>
    <table class="stack">${
      a.codes
        .map(
          (
            c,
          ) => `<tr><td><b>${esc(c.code)}</b></td><td>${esc(c.description)}</td><td>from the note: <q>${esc(c.source_words)}</q><div class="muted">${esc(c.line_text)}</div></td><td>${tag(c.state)}${c.decided_by_name ? `<div class="muted">${esc(c.decided_by_name)}</div>` : ""}</td>
      <td><form class="inline" method="post" action="/codes/${c.id}">${csrfField(csrf)}<button class="small quiet" name="state" value="accepted">Accept</button> <button class="small quiet" name="state" value="rejected">Reject</button></form></td></tr>`,
        )
        .join("") || `<tr><td class="muted">No suggestions yet.</td></tr>`
    }</table>
    <form method="post" action="/notes/${full.note.id}/codes" style="margin-top:10px">${csrfField(csrf)}<button class="quiet">Suggest codes from the note</button></form></div>`
      : full?.note.status === "replaced"
        ? `<div class="card"><p class="muted">This version was replaced by a correction. Its documents are out of date.</p>
      <table class="stack">${a.documents.map((d) => `<tr><td><a href="/documents/${d.id}">${esc(d.title)}</a></td><td>${tag(d.status)}</td></tr>`).join("")}</table></div>`
        : "";

  const signedOnce = a.versions.some((v) => v.status !== "draft");
  const editVisit =
    user.role !== "admin" && !signedOnce
      ? `<details style="margin-top:10px"><summary>Edit visit details</summary><form method="post" action="/visits/${visit.id}/details">${csrfField(csrf)}
    <div class="grid"><div><label>Clinician</label><select aria-label="Clinician" name="clinicianId">${a.clinicians.map((c) => option(String(c.id), c.name, c.id === visit.clinician_id)).join("")}</select></div>
    <div><label>Visit date</label><input aria-label="Visit date" type="date" name="visitDate" value="${esc(day(visit.visit_date))}" required></div>
    <div><label>Visit type</label><select aria-label="Visit type" name="visitType">${VISIT_TYPES.map((t) => option(t, words(t), t === visit.visit_type)).join("")}</select></div>
    <div><label>Reason for visit (optional)</label><input aria-label="Reason for visit (optional)" name="reason" value="${esc(visit.reason)}"></div></div>
    ${a.versions.length ? `<p class="muted">The transcript cannot be changed once a note has been drafted from it.</p>` : `<label>Transcript</label><textarea aria-label="Transcript" name="transcript" rows="10">${esc(visit.transcript)}</textarea>`}
    <p><button class="quiet">Save details</button></p></form></details>`
      : "";
  const speakers = speakersOf(visit.transcript);
  const signedOnceYet = a.versions.some((v) => v.status !== "draft");
  const whoIsClinician = `<label>Which of them is the clinician</label><select aria-label="Which of them is the clinician" name="clinician">${option("", "not said yet", !visit.clinician_label)}${speakers
    .map((sp) => option(sp.label, sp.label, sp.label === visit.clinician_label))
    .join("")}</select>`;
  const speakerForm =
    user.role === "admin" || signedOnceYet || !speakers.length
      ? ""
      : !a.versions.length
        ? `<details style="margin-top:10px"><summary>Who is speaking</summary><form method="post" action="/visits/${visit.id}/speakers">${csrfField(csrf)}
    <p class="muted">Rename a speaker on every line it has. Only the labels change, never the words. Renaming can be done until a note is drafted.</p>
    ${speakers.map((sp) => `<div class="row"><label style="margin:0;min-width:150px">${esc(sp.label)} <span class="muted">(${sp.lines} line${sp.lines === 1 ? "" : "s"})</span></label><input name="speaker:${esc(sp.label)}" value="${esc(sp.label)}" maxlength="40"></div>`).join("")}
    ${whoIsClinician}<p class="muted">Scribe does not guess who the clinician is. Saying so here lets it list what the clinician said that the note did not use.</p>
    <p><button class="quiet">Save speakers</button></p></form></details>`
        : `<details style="margin-top:10px"><summary>Which speaker is the clinician</summary><form method="post" action="/visits/${visit.id}/speakers">${csrfField(csrf)}${whoIsClinician}
    <p><button class="quiet">Save</button></p></form></details>`;
  const player = a.hasRecording
    ? `<audio id="recording" controls preload="none" src="/visits/${visit.id}/recording" style="width:100%;margin:6px 0"></audio><div id="recording-note" class="muted"></div>`
    : "";
  const kind = visit.transcript_kind === "dictation" ? " This is the clinician's own dictation, not a conversation." : "";
  const how =
    kind +
    " " +
    (visit.transcript_source === "audio"
      ? `From a recording, transcribed by ${esc(visit.transcribed_by)}.`
      : visit.transcript_source === "file"
        ? "From an uploaded file."
        : "Typed or pasted.");
  return `${head}<div class="two"><div><div class="card sticky"><h2 style="margin-top:0">Transcript</h2><p class="muted" style="margin-top:0">${how}${visit.transcript_marks ? " Times in the recording are known for each part." : ""}</p>${player}<div id="transcript" class="transcript">${esc(visit.transcript)}</div>${speakerForm}${editVisit}</div></div>
    <div>${noteHtml}${paperwork}${versions}</div></div><script src="/app.js"></script>`;
}

export function documentPage(d: FullDocument, user: User, csrf: string): Html {
  const draft = d.doc.status === "draft";
  const rows = d.check.rows
    .map((r) => {
      const f = d.fields.find((x) => x.token === r.token)!;
      return `<tr><td><b>${esc(r.label)}</b><div class="muted">${esc(r.token)}</div></td>
      <td>${draft ? `<form method="post" action="/fields/${f.id}">${csrfField(csrf)}<textarea name="value" aria-label="${esc(r.label)}" rows="${Math.min(6, Math.max(1, String(r.value ?? "").split("\n").length))}">${esc(r.value)}</textarea><button class="small quiet">Save by hand</button></form>` : `<div style="white-space:pre-wrap">${esc(r.value)}</div>`}</td>
      <td>${tag(r.state === "ok" ? f.source : r.state, r.state === "ok" ? ({ record: "record on file", note: "signed note", clinician: "typed by a person" } as Record<string, string>)[f.source] : r.state === "missing" ? "still blank" : "no source")}
        <div class="src muted">${esc(r.said)}${f.source_ref && r.state === "ok" && f.source !== "clinician" ? ` <code>${esc(f.source_ref)}</code>` : ""}${f.edited_by_name ? ` (${esc(f.edited_by_name)})` : ""}</div></td></tr>`;
    })
    .join("");
  const approve = draft
    ? user.role === "clinician"
      ? `<div class="signbox"><h2 style="margin-top:0">Approve</h2>
      <form method="post" action="/documents/${d.doc.id}/approve">${csrfField(csrf)}<label style="color:var(--ink)"><input type="checkbox" name="yes" value="1" required> ${esc(APPROVALS.approve_document.says)}</label>
      <p><button ${d.check.readyToApprove && d.current ? "" : "disabled"}>Approve as ${esc(user.name)}</button></p></form>
      <p class="muted">A document cannot be downloaded until a clinician approves it. Scribe sends nothing anywhere by itself.</p></div>`
      : `<p class="muted">A clinician must approve this document before it can be downloaded.</p>`
    : "";
  const waiting = d.doc.needs_second && !d.doc.second_approved_by;
  const second = d.doc.second_approved_by
    ? `Second approval by <b>${esc(d.doc.second_approved_by_name)}</b> on ${esc(when(d.doc.second_approved_at))}. `
    : waiting
      ? `<b>Waiting for a second clinician.</b> It cannot be downloaded until another clinician approves it too. `
      : "";
  const secondForm =
    d.doc.status === "approved" && waiting && user.role === "clinician" && user.id !== d.doc.approved_by
      ? `<div class="signbox"><h2 style="margin-top:0">Second approval</h2><form method="post" action="/documents/${d.doc.id}/approve-second">${csrfField(csrf)}<label style="color:var(--ink)"><input type="checkbox" name="yes" value="1" required> ${esc(APPROVALS.second_approve_document.says)}</label><p><button>Approve as second clinician, ${esc(user.name)}</button></p></form></div>`
      : "";
  const status =
    d.doc.status === "approved"
      ? `<p>${tag("approved")} Approved by <b>${esc(d.doc.approved_by_name)}</b> on ${esc(when(d.doc.approved_at))}. ${second}${d.current && !waiting ? `<a class="btn" href="/documents/${d.doc.id}/download">Download ${d.fileType === "pdf" ? "PDF" : "Word file"}</a>${d.fileType === "docx" ? ` <a class="btn quiet" href="/documents/${d.doc.id}/download?as=pdf">Download as plain PDF</a>` : ""}` : ""}</p>`
      : d.doc.status === "replaced"
        ? `<p class="flash bad">This document was replaced by a newer one. It is kept as a record and cannot be edited, approved or downloaded.</p>`
        : d.doc.status === "out_of_date"
          ? `<p class="flash bad">This document is out of date: the note was corrected after it was made. It cannot be approved or downloaded. Make it again from the current signed note.</p>`
          : "";
  return `<p><a href="/visits/${d.doc.visit_id}">Back to the visit</a></p><h1>${esc(d.doc.title)} ${tag(d.doc.status)}</h1>${status}
    <div class="flash ${d.check.problems ? "bad" : ""}">${esc(d.check.headline)}</div>
    ${d.warnings.map((x) => `<div class="flash bad">${esc(x)}</div>`).join("")}
    <div class="two"><div><div class="card"><h2 style="margin-top:0">Every blank and where its value came from</h2><table class="stack"><tr><th>Blank</th><th>Value</th><th>Source</th></tr>${rows}</table></div>${approve}${secondForm}</div>
    <div><div class="card"><h2 style="margin-top:0">${d.fileType === "pdf" ? "The form's fields" : "Preview"}</h2><div class="preview">${esc(d.text)}</div>
      ${d.fileType === "pdf" ? `<p class="muted">This is a PDF form. Its page is seen in the downloaded file.${d.untouched.length ? ` Tick boxes and choices are not filled by Scribe and are left for a person: ${esc(d.untouched.join(", "))}.` : ""}</p>` : ""}</div></div></div>`;
}

export function templatesPage(templates: Row[], csrf: string): Html {
  return `<h1>Templates</h1><p class="muted">A template is your own Word (.docx) file with each blank written in square brackets, like [Patient Name], or drawn as a line of underscores, like Name: ______, or a fillable PDF form, whose own text fields are the blanks. Your letterhead and layout are kept as they are.</p>
  <div class="card"><table class="stack"><tr><th>Name</th><th>Kind</th><th>Blanks mapped</th></tr>${templates.map((t) => `<tr><td><a href="/templates/${t.id}">${esc(t.name)}</a> ${t.file_type === "pdf" ? tag("draft", "PDF form") : ""}</td><td>${esc(TEMPLATE_KIND_LABEL[t.kind as keyof typeof TEMPLATE_KIND_LABEL] ?? t.kind)}</td><td>${Object.keys(t.blank_map ?? {}).length}</td></tr>`).join("")}</table></div>
  <div class="card"><h2>Add a template</h2><form method="post" action="/templates" enctype="multipart/form-data">${csrfField(csrf)}
  <div class="grid"><div><label>Name</label><input aria-label="Name" name="name" required></div><div><label>Kind</label><select aria-label="Kind" name="kind">${TEMPLATE_KINDS.map((k) => option(k, TEMPLATE_KIND_LABEL[k])).join("")}</select></div>
  <div><label>Word file (.docx) or PDF form</label><input aria-label="Word file (.docx) or PDF form" type="file" name="file" accept=".docx,.pdf" required></div></div><p><button>Upload</button></p></form></div>`;
}

export function templatePage(t: Row & { tokens: string[]; untouched?: string[] }, csrf: string): Html {
  return `<p><a href="/templates">Back to templates</a></p><h1>${esc(t.name)}</h1>
  <div class="card"><h2 style="margin-top:0">Which field fills each blank</h2><p class="muted">A blank left as "filled by hand" starts empty on each document and a person types it.${t.untouched?.length ? ` This PDF also has tick boxes or choices that Scribe does not fill: ${esc(t.untouched.join(", "))}.` : ""}</p>
  <form method="post" action="/templates/${t.id}">${csrfField(csrf)}<table class="stack"><tr><th>Blank in the file</th><th>What you call it</th><th>Filled from</th></tr>
  ${t.tokens
    .map(
      (token, i) =>
        `<tr><td><code>${esc(token)}</code><input type="hidden" name="token${i}" value="${esc(token)}"></td><td><input name="name${i}" maxlength="80" aria-label="What you call ${esc(token)}" value="${esc(t.blank_names?.[token] ?? "")}" placeholder="${esc(token.slice(1, -1))}"></td><td><select name="field${i}" aria-label="What fills ${esc(token)}">${option("", "filled by hand")}${Object.entries(
          FIELDS,
        )
          .map(([k, f]) => option(k, f.label, t.blank_map?.[token] === k))
          .join("")}</select></td></tr>`,
    )
    .join("")}
  </table><p><button>Save the map</button></p></form></div>`;
}

export function teamPage(people: Row[], me: User, csrf: string, minPassword: number): Html {
  return `<h1>People</h1><div class="card"><table class="stack"><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr>
  ${people
    .map(
      (p) => `<tr><td>${esc(p.name)}${p.credentials ? `, ${esc(p.credentials)}` : ""}</td><td>${esc(p.email)}</td><td>${esc(p.role)}</td>
    <td>${p.removed_at ? tag("rejected", "removed") : p.id === me.id ? "" : `<form class="inline" method="post" action="/team/${p.id}/remove">${csrfField(csrf)}<button class="small quiet">Remove</button></form>`}</td></tr>`,
    )
    .join("")}</table></div>
  <div class="card"><h2>Add a person</h2><form method="post" action="/team">${csrfField(csrf)}<div class="grid">
  <div><label>Name</label><input aria-label="Name" name="name" required></div><div><label>Credentials (optional)</label><input aria-label="Credentials (optional)" name="credentials" placeholder="MD, NP, RN"></div>
  <div><label>Email</label><input aria-label="Email" name="email" type="email" required></div>
  <div><label>Role</label><select aria-label="Role" name="role">${["clinician", "staff", "admin"].map((r) => option(r, r)).join("")}</select></div>
  <div><label>First password (at least ${minPassword} characters)</label><input aria-label="First password (at least ${minPassword} characters)" name="password" type="password" minlength="${minPassword}" required></div></div><p><button>Add person</button></p></form></div>`;
}

/** A note laid out for paper: no navigation and no controls. A draft says so in large letters. */
export function printNotePage(full: FullNote, visit: Row, orgName: string): Html {
  const f = formatOf(full.note);
  const signed = full.note.status !== "draft";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(f.label)} note · ${esc(visit.given_name)} ${esc(visit.family_name)}</title>
<style>body{font:12pt/1.45 Georgia,serif;color:#000;max-width:7in;margin:0.6in auto;padding:0 12px}h1{font-size:15pt;margin:0}h2{font-size:12pt;margin:14pt 0 4pt;border-bottom:1px solid #999}p{margin:3pt 0}.meta{color:#333;font-size:10.5pt}
.draft{border:2px solid #900;color:#900;padding:6pt;text-align:center;font:bold 13pt sans-serif;margin:10pt 0}.sig{margin-top:22pt;border-top:1px solid #000;padding-top:6pt}.small{font-size:9pt;color:#444;margin-top:18pt}</style></head><body>
<h1>${esc(orgName)}</h1><p class="meta">${esc(f.label)} note, version ${full.note.version}${full.note.status === "replaced" ? " (replaced by a later correction)" : ""}</p>
<p class="meta">Patient: ${esc(visit.given_name)} ${esc(visit.family_name)} · Record number: ${esc(visit.record_number)} · Visit date: ${esc(day(visit.visit_date))}</p>
${signed ? "" : `<div class="draft">DRAFT. NOT SIGNED. NOT PART OF THE RECORD.</div>`}
${f.sections
  .map(
    (s) =>
      `<h2>${esc(s.label)}</h2>${
        full.items
          .filter((i) => i.section === s.key)
          .map((i) => `<p>${esc(i.text)}</p>`)
          .join("") || "<p>Nothing was said for this section.</p>"
      }`,
  )
  .join("")}
${FACT_KINDS.filter((k) => full.facts[k].length)
  .map((k) => `<h2>${esc(KINDS[k].label)}s</h2>${full.facts[k].map((r) => `<p>${esc(sayFact[k](r))}</p>`).join("")}`)
  .join("")}
${signed ? `<p class="sig"><b>Signed by ${esc(full.note.signed_by_name)}${full.note.signed_by_credentials ? `, ${esc(full.note.signed_by_credentials)}` : ""}</b> on ${esc(when(full.note.signed_at))}</p>` : ""}
<p class="small">Drafted by: ${esc(full.note.drafted_by)}. ${esc(SAFETY_LINE)}</p></body></html>`;
}

export function changesPage(full: FullNote, visit: Row, changes: Change[]): Html {
  const f = formatOf(full.note);
  const count = (k: Change["kind"]): number => changes.filter((c) => c.kind === k).length;
  const start =
    full.note.version > 1 ? `signed version ${full.note.version - 1}` : `the draft as ${esc(full.note.drafted_by)} first wrote it`;
  return `<p><a href="/visits/${visit.id}?note=${full.note.id}">Back to the visit</a></p><h1>What changed <span class="muted">· ${esc(f.label)} note version ${full.note.version} ${tag(full.note.status)}</span></h1>
  <p class="muted">On the left, ${start}. On the right, the note as it stands${full.note.status !== "draft" ? " and was signed" : ""}. ${count("edited")} edited, ${count("removed")} removed, ${count("added")} added, ${count("kept")} kept as drafted.</p>
  <div class="card">${f.sections
    .map(
      (s) => `<h3>${esc(s.label)}</h3><table class="stack"><tr><th style="width:44%">Before</th><th style="width:44%">Now</th><th></th></tr>
    ${
      changes
        .filter((c) => c.section === s.key)
        .map(
          (
            c,
          ) => `<tr><td>${c.before == null ? "" : c.kind === "kept" ? esc(c.before) : `<span style="${c.kind === "removed" ? "text-decoration:line-through;" : ""}color:var(--bad)">${esc(c.before)}</span>`}</td>
      <td>${c.after == null ? "" : c.kind === "kept" ? esc(c.after) : `<span style="color:var(--ok)">${esc(c.after)}</span>`}</td>
      <td>${c.kind === "kept" ? "" : tag(c.kind === "removed" ? "untraced" : c.kind === "added" ? "clinician" : "draft", c.kind)}${c.by ? `<div class="muted">${esc(c.by)}</div>` : ""}</td></tr>`,
        )
        .join("") || `<tr><td colspan="3" class="muted">Nothing in this section.</td></tr>`
    }</table>`,
    )
    .join("")}</div>`;
}

export function settingsPage(org: Row, csrf: string, serverKeeps: boolean): Html {
  return `<h1>Settings</h1><div class="card"><div class="grid"><div><div class="muted">Organisation</div>${esc(org.name)}</div><div><div class="muted">Address</div>${esc(org.address) || "not stated"}</div><div><div class="muted">Phone</div>${esc(org.phone) || "not stated"}</div></div></div>
  <div class="card" style="max-width:640px"><h2 style="margin-top:0">Recordings</h2><form method="post" action="/settings/recordings">${csrfField(csrf)}
  <label style="color:var(--ink)"><input type="radio" name="policy" value="never" ${org.recording_policy === "never" ? "checked" : ""}> Do not keep recordings. Each is dropped once its transcript is saved.</label>
  <label style="color:var(--ink)"><input type="radio" name="policy" value="days" ${org.recording_policy === "days" ? "checked" : ""}> Keep each recording for <input name="days" type="number" min="1" max="3650" value="${org.recording_keep_days ?? 30}" style="width:90px"> days, then remove it.</label>
  <label style="color:var(--ink)"><input type="radio" name="policy" value="keep" ${org.recording_policy === "keep" ? "checked" : ""}> Keep recordings until someone removes them.</label>
  <p><button class="quiet">Save</button></p>
  <p class="muted">A kept recording can be played back from the visit, and each play is in the audit trail. Removal runs about once an hour.${serverKeeps ? ' This server is also set to keep every recording (KEEP_RECORDINGS=1), which overrides "do not keep".' : ""} How long recordings may be kept is your organisation's decision.</p></form></div>
  <div class="card" style="max-width:640px"><h2 style="margin-top:0">Documents that need two clinicians</h2><form method="post" action="/settings/second-approval">${csrfField(csrf)}
  ${TEMPLATE_KINDS.map((k) => `<label style="color:var(--ink)"><input type="checkbox" name="kind_${k}" value="1" ${(org.second_approval_kinds as string[]).includes(k) ? "checked" : ""}> ${esc(TEMPLATE_KIND_LABEL[k])}</label>`).join("")}
  <p><button class="quiet">Save</button></p><p class="muted">A document of a ticked kind cannot be downloaded until a second, different clinician approves it. A document already waiting keeps waiting if you untick its kind.</p></form></div>
  <div class="card" style="max-width:640px"><h2 style="margin-top:0">Reminder beside the record button</h2><form method="post" action="/settings/consent">${csrfField(csrf)}
  <label>Your organisation's own words about telling patients and getting their agreement before recording</label><textarea aria-label="Your organisation's own words about telling patients and getting their agreement before recording" name="consent" rows="3" maxlength="600" required>${esc(org.consent_reminder)}</textarea>
  <p><button class="quiet">Save reminder</button></p><p class="muted">Scribe supplies no legal wording. What must be said and agreed before recording is your organisation's decision.</p></form></div>
  <div class="card" style="max-width:640px"><h2 style="margin-top:0">Your word list</h2><form method="post" action="/settings/vocabulary">${csrfField(csrf)}
  <label>One word or phrase per line: names of medicines, clinics and people as you spell them</label><textarea aria-label="One word or phrase per line: names of medicines, clinics and people as you spell them" name="vocabulary" rows="8">${esc(org.vocabulary)}</textarea>
  <p><button class="quiet">Save word list</button></p>
  <p class="muted">The list is given to the transcriber as a hint, and after transcription any listed word found in another letter case is written exactly as listed. It does not correct a word the transcriber heard as a different word.</p></form></div>`;
}

export function recipientsPage(rows: Row[], user: User, csrf: string): Html {
  const keeps = user.role !== "clinician";
  return `<h1>Recipients</h1><p class="muted">Specialists, payers and facilities your letters go to. Pick one when you fill a document and it fills the blanks [Recipient Name], [Recipient Address], [Recipient Phone], [Recipient Fax] and [Recipient Specialty]. Scribe sends nothing: a person does.</p>
  <div class="card"><table class="stack"><tr><th>Name</th><th>Kind</th><th>Specialty</th><th>Address</th><th>Phone</th><th>Fax</th><th></th></tr>${
    rows
      .map(
        (r) =>
          `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.kind)}</td><td>${esc(r.specialty)}</td><td>${esc(r.address)}</td><td>${esc(r.phone)}</td><td>${esc(r.fax)}</td><td>${keeps ? `<form class="inline" method="post" action="/recipients/${r.id}/remove">${csrfField(csrf)}<button class="small quiet">Remove</button></form>` : ""}</td></tr>`,
      )
      .join("") || `<tr><td class="muted" colspan="7">None yet.</td></tr>`
  }</table></div>
  ${keeps ? `<div class="card"><h2 style="margin-top:0">Add a recipient</h2><form method="post" action="/recipients">${csrfField(csrf)}<div class="grid">${kindInputs(KINDS.recipient.fields)}</div><p><button>Add recipient</button></p></form></div>` : ""}`;
}

export function formatsPage(custom: Row[], csrf: string): Html {
  const list = (sections: Array<{ label: string; part: string }>): Html =>
    sections.map((x) => `${esc(x.label)} <span class="muted">(${esc(x.part)})</span>`).join(" · ");
  return `<h1>Note formats</h1><p class="muted">Nine formats come with Scribe. You can add your own. A note keeps the format it was drafted in, even if you remove the format later.</p>
  <div class="card"><h2 style="margin-top:0">Your formats</h2><table class="stack">${
    custom
      .map(
        (c) => `<tr><td><b>${esc(c.label)}</b></td><td>${list(c.sections)}</td>
    <td><form class="inline" method="post" action="/formats/${c.id}/remove">${csrfField(csrf)}<button class="small quiet">Remove</button></form></td></tr>`,
      )
      .join("") || `<tr><td class="muted">None yet.</td></tr>`
  }</table></div>
  <div class="card"><h2 style="margin-top:0">Add a format</h2><form method="post" action="/formats">${csrfField(csrf)}
  <label>Name</label><input aria-label="Name" name="label" required maxlength="80" style="width:100%;max-width:420px">
  <label>Sections, one per line, written as: Section name | part</label>
  <textarea aria-label="Sections, one per line, written as: Section name | part" name="sections" rows="7" required placeholder="What the client reported | history&#10;Range of motion and strength | exam&#10;Assessment | assessment&#10;Goals and plan of care | plan"></textarea>
  <p class="muted">The part is one of: ${PARTS.join(", ")}. It tells Scribe which lines fill which blanks in letters, and where code suggestions come from. A format needs at least one history, one assessment and one plan section.</p>
  <p><button>Add format</button></p></form></div>
  <div class="card"><h2 style="margin-top:0">Formats that come with Scribe</h2><table class="stack">${NOTE_FORMATS.map((f) => `<tr><td><b>${esc(FORMATS[f].label)}</b></td><td>${list(FORMATS[f].sections)}</td></tr>`).join("")}</table></div>`;
}

export function modelUsePage(calls: Row[], a: { limit: number | null; used: number }, csrf: string): Html {
  return `<h1>Model use</h1><p class="muted">One row per call to a model: who, what for, which model, how big, how long. The content of a transcript, a note or an answer is never kept here.</p>
  <div class="card"><p><b>${a.used}</b> model call${a.used === 1 ? "" : "s"} this month${a.limit != null ? ` of a limit of <b>${a.limit}</b>` : ", with no limit set"}.</p>
  <form method="post" action="/model-use/limit" class="row">${csrfField(csrf)}<label style="margin:0">Limit on model calls in a month (empty for none)</label><input aria-label="Limit on model calls in a month (empty for none)" name="limit" type="number" min="0" step="1" value="${a.limit ?? ""}" style="width:110px"><button class="quiet">Save limit</button></form>
  <p class="muted">A warning shows from four fifths of the limit. At the limit, drafting stops with a plain message; notes can still be written and signed by hand.</p></div>
  <div class="card"><table class="stack"><tr><th>When</th><th>Who</th><th>What for</th><th>Model</th><th>Sent</th><th>Returned</th><th>Took</th><th>Tokens</th><th>Cost</th><th>Result</th></tr>
  ${calls.map((c) => `<tr><td>${esc(when(c.at))}</td><td>${esc(c.user_name)}</td><td>${esc(c.purpose)}</td><td>${esc(c.model)}${c.left_server ? ` ${tag("untraced", "left this server")}` : ""}</td><td>${c.input_chars} characters</td><td>${c.output_chars ?? ""}${c.output_chars != null ? " characters" : ""}</td><td>${c.ms} ms${c.tries > 1 ? `, ${c.tries} tries` : ""}</td><td>${c.input_tokens == null ? "not reported" : `${c.input_tokens} in, ${c.output_tokens} out`}</td><td>${c.cost_usd == null ? "unknown" : `$${Number(c.cost_usd).toFixed(6)}`}</td><td>${c.ok ? tag("ok", "worked") : tag("untraced", c.failure === "declined" ? "declined by the model" : c.failure === "unreadable" ? "answer unreadable" : c.failure === "timed_out" ? "did not answer in time" : "failed")}</td></tr>`).join("") || `<tr><td colspan="10" class="muted">No model calls yet.</td></tr>`}</table></div>${calls.length >= 300 ? `<p class="muted">Showing the newest 300 calls. The count above covers the whole month.</p>` : ""}`;
}

export function accountPage(user: User, csrf: string, minPassword: number): Html {
  return `<h1>Your account</h1><div class="card"><div class="grid"><div><div class="muted">Name</div>${esc(user.name)}${user.credentials ? `, ${esc(user.credentials)}` : ""}</div><div><div class="muted">Email</div>${esc(user.email)}</div><div><div class="muted">Role</div>${esc(user.role)}</div></div></div>
  <div class="card" style="max-width:480px"><h2 style="margin-top:0">Change your password</h2><form method="post" action="/account/password">${csrfField(csrf)}
  <label>Current password</label><input aria-label="Current password" type="password" name="current" required autocomplete="current-password" style="width:100%">
  <label>New password (at least ${minPassword} characters)</label><input aria-label="New password (at least ${minPassword} characters)" type="password" name="next" minlength="${minPassword}" required autocomplete="new-password" style="width:100%">
  <p><button>Change password</button></p><p class="muted">Changing it signs you out on every other device.</p></form></div>
  ${
    user.role === "clinician"
      ? `<div class="card" style="max-width:480px"><h2 style="margin-top:0">How your drafts are worded</h2><form method="post" action="/account/style">${csrfField(csrf)}
  <label>Lines</label><select aria-label="Lines" name="style">${option("bullets", "Short clinical phrases", user.style?.style === "bullets")}${option("prose", "Full sentences", user.style?.style === "prose")}</select>
  <label>Length</label><select aria-label="Length" name="length">${["brief", "standard", "detailed"].map((l) => option(l, l, user.style?.length === l)).join("")}</select>
  <p><button class="quiet">Save</button></p><p class="muted">This changes how a model is asked to word your drafts. It never changes the rule that every line shows the transcript words it came from. The stand-in ignores it.</p></form></div>`
      : ""
  }`;
}

export function auditPage(events: Row[]): Html {
  const say = (v: unknown): string => (v == null ? "nothing" : typeof v === "object" ? JSON.stringify(v) : String(v));
  const change = (e: Row): Html =>
    ((e.changes as Array<{ field: string; before: unknown; after: unknown }> | null) ?? [])
      .map(
        (c) =>
          `<div><b>${esc(words(c.field))}</b>: <span style="color:var(--bad)">${esc(say(c.before))}</span> to <span style="color:var(--ok)">${esc(say(c.after))}</span></div>`,
      )
      .join("");
  return `<h1>Audit trail</h1><p class="muted">Who viewed, signed, approved and exported what, and for each change the value before and after. Rows are added and read; the app cannot change or remove them. Showing the latest ${events.length}.</p>
  <div class="card"><table class="stack"><tr><th>When</th><th>Who</th><th>What</th><th>Record</th><th>Detail</th><th>Before and after</th><th>From</th></tr>
  ${events.map((e) => `<tr><td>${esc(when(e.at))}</td><td>${esc(e.user_name ?? "")}</td><td>${esc(words(e.action))}</td><td>${e.subject_kind ? `${esc(e.subject_kind)} ${e.subject_id}` : ""}</td><td>${esc(e.detail)}</td><td>${change(e)}</td><td class="muted">${esc(e.address)}${e.request_id ? `<div title="The request that asked for this">${esc(String(e.request_id).slice(0, 8))}</div>` : ""}</td></tr>`).join("")}</table></div>`;
}
