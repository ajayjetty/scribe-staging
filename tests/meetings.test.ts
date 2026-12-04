/** Roadmap item 17: a call or meeting notes become proposed tasks, follow-ups and record updates. Nothing is applied or sent on its own. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { within, world, type World } from "./helpers";
import { DEMO_MEETINGS } from "../server/demo/meetings";
import { getModel } from "../server/model";
import { llmModel } from "../server/model/llm";
import { acceptItem, closeTask, createMeeting, dropItem, getMeeting, listTasks, namesFor, storeMeetingDraft } from "../server/meetings";
import type { User } from "../server/notes";

let w: World, doc: User, staff: User, admin: User, meetingId: number, jordan: number, casey: number;
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
const demo = DEMO_MEETINGS.huddle;
const item = async (text: RegExp) => (await inA((q) => getMeeting(q, meetingId))).items.find((i) => text.test(i.text))!;

beforeAll(async () => {
  w = await world();
  [doc, staff, admin] = await Promise.all([w.user(w.orgA, "clinician"), w.user(w.orgA, "staff"), w.user(w.orgA, "admin")]);
  const ids = await inA((q) =>
    q("SELECT id, record_number FROM patients WHERE record_number = ANY($1) ORDER BY record_number", [demo.patients]),
  );
  [jordan, casey] = ids.map((r) => r.id);
  meetingId = await inA((q) =>
    createMeeting(q, staff, {
      kind: demo.kind,
      title: demo.title,
      heldOn: "2026-12-04",
      transcript: demo.transcript,
      patientIds: [jordan, casey],
    }),
  );
  const v = await inA((q) => getMeeting(q, meetingId));
  const n = namesFor(v);
  const drafted = await getModel().meeting(v.meeting.transcript, n.people, n.patients);
  await inA((q) => storeMeetingDraft(q, staff, meetingId, drafted));
});
afterAll(() => w.db.close());

describe("meeting to tasks", () => {
  it("every item of the demo meeting is found in its transcript and names only linked patients and real people", async () => {
    const v = await inA((q) => getMeeting(q, meetingId));
    expect(v.items).toHaveLength(demo.recorded.length);
    for (const i of v.items) {
      expect(i.source).toBe("transcript");
      expect(v.meeting.transcript.slice(i.quote_start, i.quote_end)).toBe(i.quote);
      expect(i.state).toBe("proposed");
    }
    expect(v.items.filter((i) => i.kind === "record_update").map((i) => [i.field, i.new_value])).toEqual([
      ["phone", "555-0199"],
      ["insurer_name", "Sample Mutual"],
      ["member_id", "SM-000777"],
    ]);
    // Morgan was not linked to the meeting, so the follow-up about her names no patient.
    expect((await item(/Morgan/)).patient_id).toBeNull();
    expect((await item(/fax/)).assignee_id).toBeNull();
  });

  it("changes nothing until a person says yes: the record is unchanged and the task list empty", async () => {
    const p = (await inA((q) => q("SELECT phone FROM patients WHERE id = $1", [jordan])))[0];
    expect(p.phone).toBe("555-0111");
    expect(await inA((q) => listTasks(q, staff.id))).toHaveLength(0);
  });

  it("a record update changes the record only when accepted, and the audit trail keeps before, after and the words", async () => {
    const phone = await item(/phone number/);
    await expect(inA((q) => acceptItem(q, staff, phone.id, false))).rejects.toThrow(/Tick the box/);
    await expect(inA((q) => acceptItem(q, admin, phone.id, true))).rejects.toThrow(/Clinicians and staff/);
    await expect(inA((q) => acceptItem(q, staff, phone.id, true, { text: "Something else" }))).rejects.toThrow(/cannot be changed/);
    await inA((q) => acceptItem(q, staff, phone.id, true));
    expect((await inA((q) => q("SELECT phone FROM patients WHERE id = $1", [jordan])))[0].phone).toBe("555-0199");
    const ev = (
      await inA((q) =>
        q("SELECT detail, changes FROM audit_events WHERE action = 'edit_patient' AND subject_id = $1 ORDER BY id DESC", [jordan]),
      )
    )[0];
    expect(ev.changes).toEqual([{ field: "phone", before: "555-0111", after: "555-0199" }]);
    expect(ev.detail).toContain("Her new phone number is 555-0199.");
    await expect(inA((q) => acceptItem(q, staff, phone.id, true))).rejects.toThrow(/already decided/);
  });

  it("dropping changes nothing; an accepted task goes on the list and is closed, never deleted", async () => {
    const insurer = await item(/insurer/);
    await inA((q) => dropItem(q, doc, insurer.id));
    expect((await inA((q) => q("SELECT insurer_name FROM patients WHERE id = $1", [casey])))[0].insurer_name).toBe("Example Health Plan");
    const call = await item(/throat swab/);
    await inA((q) => acceptItem(q, staff, call.id, true, { dueOn: "2026-12-11" }));
    const tasks = await inA((q) => listTasks(q, staff.id));
    expect(tasks.map((t) => [t.text, t.due_on, t.assignee])).toEqual([[call.text, "2026-12-11", "Sam Ortega"]]);
    await inA((q) => closeTask(q, staff, tasks[0].id, "done"));
    expect(await inA((q) => listTasks(q, staff.id))).toHaveLength(0);
    await expect(inA((q) => q("DELETE FROM tasks WHERE id = $1", [tasks[0].id]))).rejects.toThrow(/permission denied/);
  });

  it("an item whose words are not found, or whose number is not in its words, is marked and cannot be accepted: by the app or the database", async () => {
    const id = await inA((q) =>
      createMeeting(q, staff, {
        kind: "phone_call",
        title: "Call (demo)",
        heldOn: "2026-12-04",
        transcript: "Please call Jordan back.",
        patientIds: [jordan],
      }),
    );
    await inA((q) =>
      storeMeetingDraft(q, staff, id, [
        {
          kind: "task",
          text: "Call Jordan back",
          assigneeId: null,
          patientId: jordan,
          field: null,
          newValue: null,
          quote: "Please call Jordan back.",
        },
        { kind: "task", text: "Book an x-ray", assigneeId: null, patientId: null, field: null, newValue: null, quote: "Book an x-ray." },
        {
          kind: "task",
          text: "Call Jordan back in 3 days",
          assigneeId: null,
          patientId: null,
          field: null,
          newValue: null,
          quote: "Please call Jordan back.",
        },
        {
          kind: "record_update",
          text: "New phone",
          assigneeId: null,
          patientId: jordan,
          field: "phone",
          newValue: "555-0100",
          quote: "Please call Jordan back.",
        },
        {
          kind: "task",
          text: "Someone else's patient",
          assigneeId: 99999,
          patientId: 99999,
          field: null,
          newValue: null,
          quote: "Please call Jordan back.",
        },
      ]),
    );
    const items = (await inA((q) => getMeeting(q, id))).items;
    expect(items.map((i) => i.source)).toEqual(["transcript", "untraced", "untraced", "untraced", "transcript"]);
    expect([items[4].assignee_id, items[4].patient_id]).toEqual([null, null]);
    await expect(inA((q) => acceptItem(q, doc, items[1].id, true))).rejects.toThrow(
      "The words of this item are not found in the meeting. Drop it, or add it by hand as a task.",
    );
    await expect(
      inA((q) => q("UPDATE meeting_items SET state = 'accepted', decided_by = $1 WHERE id = $2", [doc.id, items[3].id])),
    ).rejects.toThrow(/cannot be accepted/);
    await expect(inA((q) => storeMeetingDraft(q, staff, id, []))).rejects.toThrow(/already drafted/);
  });

  it("the database refuses a decided item being changed, an unlinked patient, and a task from a proposal", async () => {
    const accepted = await item(/phone number/);
    await expect(inA((q) => q("UPDATE meeting_items SET new_value = '555-0000' WHERE id = $1", [accepted.id]))).rejects.toThrow(
      /cannot be changed/,
    );
    const fax = await item(/fax/);
    const morgan = (await inA((q) => q("SELECT id FROM patients WHERE record_number = 'HS-0003'")))[0].id;
    await expect(inA((q) => q("UPDATE meeting_items SET patient_id = $1 WHERE id = $2", [morgan, fax.id]))).rejects.toThrow(
      /linked to its meeting/,
    );
    await expect(
      inA((q) => q("INSERT INTO tasks (org_id, item_id, kind, text) VALUES ($1, $2, 'task', 'x')", [w.orgA, fax.id])),
    ).rejects.toThrow(/accepted item/);
  });

  it("another organisation sees none of it and cannot link its own patient", async () => {
    const other = await w.user(w.orgB, "clinician");
    expect(await within(w, w.orgB, (q) => q("SELECT id FROM meetings"))).toHaveLength(0);
    expect(await within(w, w.orgB, (q) => q("SELECT id FROM meeting_items"))).toHaveLength(0);
    await expect(within(w, w.orgB, (q) => getMeeting(q, meetingId))).rejects.toThrow(/not found/);
    await expect(
      within(w, w.orgB, (q) =>
        createMeeting(q, other, { kind: "other", title: "x", heldOn: "2026-12-04", transcript: "x", patientIds: [jordan] }),
      ),
    ).rejects.toThrow(/not found/);
  });

  it("the prompt asks for exact words, ids from the lists, and nothing sent or decided", async () => {
    let seen = "";
    const m = llmModel("fake", false, async (system, user) => {
      seen = system + user;
      return { items: [] } as never;
    });
    await m.meeting("Notes.", [{ id: 1, name: "A" }], [{ id: 2, name: "B" }]);
    expect(seen).toMatch(/exact words/);
    expect(seen).toMatch(/no medical advice and make no diagnosis/);
    expect(seen).toMatch(/Send nothing, decide nothing/);
    expect(seen).toContain("1: A");
    expect(seen).toContain("2: B");
  });
  it("says plainly why it refuses", async () => {
    const make = (m: Partial<Parameters<typeof createMeeting>[2]>) =>
      inA((q) =>
        createMeeting(q, staff, { kind: "other", title: "Call (demo)", heldOn: "2026-12-04", transcript: "x", patientIds: [], ...m }),
      );
    await expect(make({ kind: "lunch" })).rejects.toThrow("Pick what kind of meeting it was.");
    await expect(make({ title: " " })).rejects.toThrow("Give the meeting a title of at most 200 characters.");
    await expect(make({ heldOn: "today" })).rejects.toThrow("Give the date the meeting was held.");
    await expect(make({ transcript: " " })).rejects.toThrow("Paste the notes or the transcript of the meeting.");
    await expect(make({ patientIds: [99999] })).rejects.toThrow("That patient was not found.");
    await expect(inA((q) => getMeeting(q, 99999))).rejects.toThrow("That meeting was not found.");
    const id = await make({ transcript: "New member id SM-1. Call back." });
    await inA((q) =>
      storeMeetingDraft(q, staff, id, [
        {
          kind: "record_update",
          text: "Member id SM-1",
          assigneeId: null,
          patientId: null,
          field: "member_id",
          newValue: "SM-1",
          quote: "New member id SM-1.",
        },
        { kind: "task", text: "Call back", assigneeId: null, patientId: null, field: null, newValue: null, quote: "Call back." },
      ]),
    );
    await expect(inA((q) => storeMeetingDraft(q, staff, id, []))).rejects.toThrow("This meeting was already drafted.");
    const [upd, call] = (await inA((q) => getMeeting(q, id))).items;
    await expect(inA((q) => acceptItem(q, staff, upd.id, true))).rejects.toThrow("Pick the patient this change is for.");
    await expect(inA((q) => acceptItem(q, staff, upd.id, true, { text: "x" }))).rejects.toThrow(
      "A record update's words cannot be changed. Drop it and change the record by hand.",
    );
    await expect(inA((q) => acceptItem(q, staff, call.id, true, { text: "y".repeat(1001) }))).rejects.toThrow(
      "Keep the item to at most 1000 characters.",
    );
    await expect(inA((q) => acceptItem(q, staff, call.id, true, { dueOn: "soon" }))).rejects.toThrow("Give the due date as a date.");
    await expect(inA((q) => acceptItem(q, staff, 99999, true))).rejects.toThrow("That item was not found.");
    await expect(inA((q) => dropItem(q, admin, call.id))).rejects.toThrow("Clinicians and staff decide what a meeting drafted.");
    await inA((q) => dropItem(q, staff, call.id));
    await expect(inA((q) => dropItem(q, staff, call.id))).rejects.toThrow("This item was already decided.");
    await expect(inA((q) => closeTask(q, staff, 99999, "done"))).rejects.toThrow("That task was not found.");
    const done = (await inA((q) => q("SELECT id FROM tasks WHERE state = 'done'")))[0].id;
    await expect(inA((q) => closeTask(q, staff, done, "dropped"))).rejects.toThrow("This task is already closed.");
    await expect(getModel().meeting("Not a demo meeting.", [], [])).rejects.toThrow("this meeting");
  });
});
