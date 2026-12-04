/** Meetings drafted into tasks, follow-ups and record updates (roadmap item 17), and the task list. */
import { getModel } from "../model";
import { logged } from "../modelCalls";
import {
  acceptItem,
  closeTask,
  createMeeting,
  dropItem,
  getMeeting,
  listMeetings,
  listTasks,
  namesFor,
  storeMeetingDraft,
} from "../meetings";
import * as views from "../views/meetings";
import { id, type Routes } from "./context";

const list = (v: unknown): number[] => (v == null || v === "" ? [] : Array.isArray(v) ? v : [v]).map(id);
const optional = (v: unknown): number | null => (v == null || v === "" ? null : id(v));

export function register(c: Routes): void {
  const { db, get, post, walled, show, flashTo, only } = c;
  get("/meetings", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const { rows, patients } = await walled(req, async (q) => ({
      rows: await listMeetings(q),
      patients: await q("SELECT id, given_name, family_name, record_number FROM patients ORDER BY family_name, id"),
    }));
    await show(req, res, "Meetings", views.meetingsPage(rows, patients, req.session!.csrf, new Date().toISOString().slice(0, 10)));
  });
  post("/meetings", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const b = req.body;
    const mid = await walled(req, (q, u) =>
      createMeeting(q, u, {
        kind: String(b.kind ?? ""),
        title: String(b.title ?? ""),
        heldOn: String(b.heldOn ?? ""),
        transcript: String(b.transcript ?? ""),
        patientIds: list(b.patientIds),
      }),
    );
    flashTo(res, `/meetings/${mid}`, "Meeting saved. Draft it when you are ready.");
  });
  get("/meetings/:id", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const v = await walled(req, (q) => getMeeting(q, id(req.params.id)));
    await show(req, res, v.meeting.title, views.meetingPage(v, req.session!.csrf, true));
  });
  post("/meetings/:id/draft", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const mid = id(req.params.id);
    const v = await walled(req, (q) => getMeeting(q, mid));
    const n = namesFor(v);
    const model = getModel();
    const drafted = await logged(db, req.user!, model, "meeting", v.meeting.transcript.length, () =>
      model.meeting(v.meeting.transcript, n.people, n.patients),
    );
    const count = await walled(req, (q, u) => storeMeetingDraft(q, u, mid, drafted));
    flashTo(res, `/meetings/${mid}`, `${count} proposed. Nothing changes until a person accepts it.`);
  });
  post("/meeting-items/:id/accept", async (req, res) => {
    const b = req.body;
    const mid = await walled(req, async (q, u) => {
      const iid = id(req.params.id);
      await acceptItem(q, u, iid, b.yes === "1", {
        text: b.text === undefined ? undefined : String(b.text),
        assigneeId: b.assigneeId === undefined ? undefined : optional(b.assigneeId),
        dueOn: b.dueOn === undefined ? undefined : String(b.dueOn) || null,
        patientId: b.patientId === undefined ? undefined : optional(b.patientId),
      });
      return (await q("SELECT meeting_id FROM meeting_items WHERE id = $1", [iid]))[0].meeting_id as number;
    });
    flashTo(res, `/meetings/${mid}`, "Accepted.");
  });
  post("/meeting-items/:id/drop", async (req, res) => {
    const mid = await walled(req, async (q, u) => {
      const iid = id(req.params.id);
      await dropItem(q, u, iid);
      return (await q("SELECT meeting_id FROM meeting_items WHERE id = $1", [iid]))[0].meeting_id as number;
    });
    flashTo(res, `/meetings/${mid}`, "Dropped. Nothing was changed.");
  });
  get("/tasks", async (req, res) => {
    only(req.user!, "clinician", "staff");
    const rows = await walled(req, (q, u) => listTasks(q, u.id));
    await show(req, res, "Tasks", views.tasksPage(rows, req.session!.csrf));
  });
  for (const how of ["done", "drop"] as const)
    post(`/tasks/:id/${how}`, async (req, res) => {
      only(req.user!, "clinician", "staff");
      await walled(req, (q, u) => closeTask(q, u, id(req.params.id), how === "done" ? "done" : "dropped"));
      flashTo(res, "/tasks", how === "done" ? "Marked done." : "Dropped.");
    });
}
