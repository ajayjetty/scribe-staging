/** Pages for roadmap item 17: meetings, the review of what one drafted, and the task list. */
import type { Row } from "../db";
import { APPROVALS } from "../approvals";
import { fieldLabel, patientName, type MeetingView } from "../meetings";
import { csrfField, esc, type Html } from "./layout";

const KIND_LABEL: Record<string, string> = { huddle: "Huddle", phone_call: "Phone call", staff_meeting: "Staff meeting", other: "Other" };
const ITEM_LABEL: Record<string, string> = { task: "Tasks", follow_up: "Follow-ups", record_update: "Record updates" };
const tag = (kind: string, label: string): Html => `<span class="tag ${esc(kind)}">${esc(label)}</span>`;

export function meetingsPage(rows: Row[], patients: Row[], csrf: string, today: string): Html {
  return `<h1>Meetings</h1><p class="muted">A call or a meeting, recorded as notes or a transcript, drafted into tasks, follow-ups and patient record updates. Each one shows the words it came from. Nothing is changed or sent until a person accepts it.</p>
  <div class="card"><table class="stack"><tr><th>Held</th><th>Title</th><th>Kind</th><th>Waiting for a decision</th></tr>${
    rows
      .map(
        (m) =>
          `<tr><td>${esc(m.held_on)}</td><td><a href="/meetings/${m.id}"><b>${esc(m.title)}</b></a></td><td>${esc(KIND_LABEL[m.kind] ?? m.kind)}</td><td>${m.drafted_at ? m.open_items : "not drafted"}</td></tr>`,
      )
      .join("") || `<tr><td class="muted" colspan="4">None yet.</td></tr>`
  }</table></div>
  <div class="card"><h2 style="margin-top:0">New meeting</h2><form method="post" action="/meetings">${csrfField(csrf)}<div class="grid">
  <div><label>Title</label><input aria-label="Title" name="title" required maxlength="200"></div>
  <div><label>Kind</label><select aria-label="Kind" name="kind">${Object.entries(KIND_LABEL)
    .map(([k, l]) => `<option value="${k}">${esc(l)}</option>`)
    .join("")}</select></div>
  <div><label>Held on</label><input aria-label="Held on" type="date" name="heldOn" value="${esc(today)}" required></div></div>
  <label>Patients discussed (Scribe never guesses who a patient is)</label>
  <select aria-label="Patients discussed" name="patientIds" multiple size="5" style="width:100%;max-width:420px">${patients
    .map((p) => `<option value="${p.id}">${esc(patientName(p))} · ${esc(p.record_number)}</option>`)
    .join("")}</select>
  <label>Notes or transcript</label><textarea aria-label="Notes or transcript" name="transcript" rows="10" required></textarea>
  <p><button>Save meeting</button></p></form></div>`;
}

function marked(transcript: string, items: Row[]): Html {
  const spans = items.filter((i) => i.quote_start != null).sort((a, b) => a.quote_start - b.quote_start);
  let out = "",
    at = 0;
  for (const s of spans) {
    if (s.quote_start < at) continue;
    out += esc(transcript.slice(at, s.quote_start)) + `<mark id="q${s.id}">${esc(transcript.slice(s.quote_start, s.quote_end))}</mark>`;
    at = s.quote_end;
  }
  return out + esc(transcript.slice(at));
}

function itemCard(i: Row, v: MeetingView, csrf: string, canDecide: boolean): Html {
  const who = v.people.find((p) => p.id === i.assignee_id)?.name;
  const pat = v.patients.find((p) => p.id === i.patient_id);
  const traced = i.source === "transcript";
  const head = `<p><b>${esc(i.text)}</b> ${traced ? "" : tag("untraced", "words not found in the meeting")} ${
    i.state === "proposed" ? "" : tag(i.state === "accepted" ? "ok" : "quiet", i.state)
  }</p>
  ${i.kind === "record_update" ? `<p>${esc(fieldLabel(i.field))}: <s>${esc(pat ? (i.state === "accepted" ? i.old_value : pat[i.field]) : i.old_value) || "(empty)"}</s> becomes <b>${esc(i.new_value)}</b>${pat ? ` for ${esc(patientName(pat))}` : ""}</p>` : ""}
  <p class="muted">${traced ? `<a href="#q${i.id}">“${esc(i.quote)}”</a>` : `“${esc(i.quote)}”`}${who ? ` · ${esc(who)}` : ""}${pat && i.kind !== "record_update" ? ` · ${esc(patientName(pat))}` : ""}${i.due_on ? ` · due ${esc(i.due_on)}` : ""}</p>`;
  if (i.state !== "proposed" || !canDecide) return `<div class="card">${head}</div>`;
  const people = `<option value="">Nobody yet</option>${v.people.map((p) => `<option value="${p.id}"${p.id === i.assignee_id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}`;
  const patients = `<option value="">No patient</option>${v.patients.map((p) => `<option value="${p.id}"${p.id === i.patient_id ? " selected" : ""}>${esc(patientName(p))}</option>`).join("")}`;
  const accept = traced
    ? `<form method="post" action="/meeting-items/${i.id}/accept">${csrfField(csrf)}
    ${i.kind === "record_update" ? "" : `<label>Words</label><input aria-label="Words" name="text" value="${esc(i.text)}" maxlength="1000" style="width:100%"><div class="grid"><div><label>Who</label><select aria-label="Who" name="assigneeId">${people}</select></div><div><label>Due</label><input aria-label="Due" type="date" name="dueOn" value="${esc(i.due_on ?? "")}"></div>`}
    ${i.kind === "record_update" ? `<label>Patient</label><select aria-label="Patient" name="patientId">${patients}</select>` : `<div><label>Patient</label><select aria-label="Patient" name="patientId">${patients}</select></div></div>`}
    <label class="row"><input type="checkbox" name="yes" value="1" required> ${esc(APPROVALS.accept_meeting_item.says)}</label>
    <button>${i.kind === "record_update" ? "Accept and change the record" : "Accept and add to tasks"}</button></form>`
    : `<p class="muted">Its words are not in the meeting, so it cannot be accepted. Drop it, or add the task by hand.</p>`;
  return `<div class="card">${head}${accept}<form class="inline" method="post" action="/meeting-items/${i.id}/drop">${csrfField(csrf)}<button class="small quiet">Drop</button></form></div>`;
}

export function meetingPage(v: MeetingView, csrf: string, canDecide: boolean): Html {
  const m = v.meeting;
  const lists = (["task", "follow_up", "record_update"] as const)
    .map((k) => {
      const rows = v.items.filter((i) => i.kind === k);
      return `<h2>${ITEM_LABEL[k]} (${rows.length})</h2>${rows.map((i) => itemCard(i, v, csrf, canDecide)).join("") || `<p class="muted">None.</p>`}`;
    })
    .join("");
  return `<h1>${esc(m.title)}</h1><p class="muted">${esc(KIND_LABEL[m.kind] ?? m.kind)} · ${esc(m.held_on)}${v.patients.length ? ` · ${v.patients.map((p) => esc(patientName(p))).join(", ")}` : ""}</p>
  ${
    m.drafted_at
      ? ""
      : `<div class="card"><form method="post" action="/meetings/${m.id}/draft">${csrfField(csrf)}<button>Draft tasks, follow-ups and record updates</button></form><p class="muted">Proposals only. Each shows the words it came from, and nothing changes until a person accepts it.</p></div>`
  }
  <div class="grid"><div class="card"><h2 style="margin-top:0">What was said</h2><div style="white-space:pre-wrap">${marked(m.transcript, v.items)}</div></div>
  <div>${m.drafted_at ? lists : ""}</div></div>`;
}

export function tasksPage(rows: Row[], csrf: string): Html {
  return `<h1>Tasks</h1><p class="muted">Tasks and follow-ups accepted from meetings. Yours first. A task is marked done or dropped, never deleted. Scribe sends nothing: a person does the task.</p>
  <div class="card"><table class="stack"><tr><th>Task</th><th>Who</th><th>Due</th><th>Patient</th><th>From</th><th></th></tr>${
    rows
      .map(
        (t) =>
          `<tr><td><b>${esc(t.text)}</b>${t.kind === "follow_up" ? ` ${tag("quiet", "follow-up")}` : ""}</td><td>${esc(t.assignee ?? "")}</td><td>${esc(t.due_on ?? "")}</td><td>${t.given_name ? esc(`${t.given_name} ${t.family_name}`) : ""}</td><td><a href="/meetings/${t.meeting_id}#q${t.item_id}">${esc(t.meeting_title)}</a></td>
      <td><form class="inline" method="post" action="/tasks/${t.id}/done">${csrfField(csrf)}<button class="small">Done</button></form> <form class="inline" method="post" action="/tasks/${t.id}/drop">${csrfField(csrf)}<button class="small quiet">Drop</button></form></td></tr>`,
      )
      .join("") || `<tr><td class="muted" colspan="6">No open tasks.</td></tr>`
  }</table></div>`;
}
