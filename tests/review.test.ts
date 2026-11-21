/** A clinician's drafting style, drafting one section again, and seeing what changed before signing. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { setModel } from "../server/model";
import { draftPrompt, llmModel } from "../server/model/llm";
import { standinModel } from "../server/model/standin";
import {
  addItem,
  amendNote,
  changesOf,
  editItem,
  getNote,
  removeItem,
  replaceSection,
  signNote,
  storeDraft,
  type User,
} from "../server/notes";
import { getVisit } from "../server/visits";

let w: World,
  server: Server,
  base: string,
  doc: User,
  staff: User,
  cookie = "",
  csrf = "";
beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: "clinician@harbor.demo", password: DEMO_PASSWORD }),
  });
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
});
afterAll(async () => {
  setModel(undefined);
  await new Promise((r) => server.close(r));
  await w.db.close();
});
const post = (path: string, body: Record<string, string> = {}) =>
  fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, _csrf: csrf }),
  });
async function drafted(reason: string): Promise<number> {
  const vid = await visitId(w, w.orgA, reason);
  const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
  return (
    await within(w, w.orgA, async (q) => storeDraft(q, doc, visit, "soap", await standinModel().draft(visit.transcript, "soap"), "test"))
  ).noteId;
}

describe("a clinician's drafting style", () => {
  it("changes the wording asked of the model and nothing else: the source rule is restated beside it", () => {
    const plain = draftPrompt("Patient: made up.", "soap");
    const styled = draftPrompt("Patient: made up.", "soap", { style: "prose", length: "brief" });
    expect(plain.user).not.toContain("full plain sentence");
    expect(styled.user).toContain("Write each line as one full plain sentence. Keep the note brief");
    expect(styled.user).toContain("How a line is worded never changes the rule: every line still carries its exact source words.");
    expect(styled.system).toBe(plain.system);
  });

  it("is saved per clinician, checked, and reaches the model on their next draft; a styled line that is not in the transcript is still caught", async () => {
    expect((await post("/account/style", { style: "poetry", length: "brief" })).status).toBe(400);
    expect((await post("/account/style", { style: "prose", length: "detailed" })).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT note_style, note_length FROM users WHERE id = $1", [doc.id])))[0]).toEqual({
      note_style: "prose",
      note_length: "detailed",
    });
    let asked = "";
    setModel(
      llmModel("fake", false, async (_s, user, schema) => {
        asked = user;
        return schema.parse({
          items: [
            { section: "subjective", text: "The patient reports a sore throat.", quote: "My throat has been sore" },
            { section: "plan", text: "The patient was prescribed antibiotics.", quote: "I will prescribe antibiotics." },
          ],
          medications: [],
          vitals: [],
          problems: [],
          planItems: [],
        });
      }),
    );
    const vid = await visitId(w, w.orgA, "Sore throat");
    expect((await post(`/visits/${vid}/draft`, { format: "soap" })).status).toBe(302);
    expect(asked).toContain("Write each line as one full plain sentence. Be thorough");
    const nid = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    expect((await within(w, w.orgA, (q) => getNote(q, nid))).items.map((i) => i.source)).toEqual(["transcript", "untraced"]);
    setModel(standinModel());
  });
});

describe("drafting one section again", () => {
  it("replaces that section's lines only: the other sections keep their ids and the clinician's edits", async () => {
    const nid = await drafted("knee");
    let full = await within(w, w.orgA, (q) => getNote(q, nid));
    const subj = full.items.find((i) => i.section === "subjective")!;
    await within(w, w.orgA, (q) => editItem(q, doc, subj.id, "Knee pain for six weeks, in the clinician's own words."));
    const plan = full.items.find((i) => i.section === "plan")!;
    await within(w, w.orgA, (q) => editItem(q, doc, plan.id, "A plan line the clinician rewrote and now wants drafted again."));
    await within(w, w.orgA, (q) => addItem(q, doc, nid, "plan", "An extra plan line."));
    const others = (await within(w, w.orgA, (q) => getNote(q, nid))).items
      .filter((i) => i.section !== "plan")
      .map((i) => [i.id, i.text, i.source]);

    await expect(
      within(w, w.orgA, async (q) =>
        replaceSection(q, staff, nid, "plan", { items: [], medications: [], vitals: [], problems: [], planItems: [] }),
      ),
    ).rejects.toThrow(/Only a clinician/);
    expect((await post(`/notes/${nid}/sections/not_a_section/redraft`)).status).toBe(400);
    const r = await post(`/notes/${nid}/sections/plan/redraft`);
    expect(decodeURIComponent(r.headers.get("location")!)).toContain(
      "That section was drafted again: 4 lines. The other sections were left as they were.",
    );

    full = await within(w, w.orgA, (q) => getNote(q, nid));
    expect(full.items.filter((i) => i.section !== "plan").map((i) => [i.id, i.text, i.source])).toEqual(others);
    const planNow = full.items.filter((i) => i.section === "plan");
    expect(planNow.map((i) => i.text)).toEqual([
      "MRI of the right knee without contrast. Prior authorization needed from the insurer.",
      "Referral to orthopedics for evaluation of the knee.",
      "Continue naproxen with food. Avoid squatting and twisting.",
      "Follow up in two weeks, after the MRI.",
    ]);
    expect(planNow.every((i) => i.source === "transcript")).toBe(true);
    expect(full.facts.planItem).toHaveLength(4); // typed facts untouched

    await within(w, w.orgA, (q) => signNote(q, doc, nid, true));
    expect((await post(`/notes/${nid}/sections/plan/redraft`)).status).toBe(409);
  });
});

describe("what changed before signing", () => {
  it("lists each line as kept, edited, removed or added, against the draft as first written", async () => {
    const nid = await drafted("Diabetes");
    let full = await within(w, w.orgA, (q) => getNote(q, nid));
    expect(changesOf(full).every((c) => c.kind === "kept")).toBe(true);
    const [first, second] = full.items;
    await within(w, w.orgA, (q) => editItem(q, doc, first.id, "Feels well. Walks most mornings."));
    await within(w, w.orgA, (q) => removeItem(q, doc, second.id));
    await within(w, w.orgA, (q) => addItem(q, doc, nid, "plan", "Patient asked for a printed summary."));
    full = await within(w, w.orgA, (q) => getNote(q, nid));
    const ch = changesOf(full).filter((c) => c.kind !== "kept");
    expect(ch).toEqual([
      { section: "subjective", kind: "removed", before: second.text, after: null },
      { section: "subjective", kind: "edited", before: first.text, after: "Feels well. Walks most mornings.", by: "Dr. Robin Vale" },
      { section: "plan", kind: "added", before: null, after: "Patient asked for a printed summary.", by: "Dr. Robin Vale" },
    ]);
    expect(changesOf(full).filter((c) => c.kind === "kept")).toHaveLength(14);

    const html = await (await fetch(`${base}/notes/${nid}/changes`, { headers: { cookie } })).text();
    expect(html).toContain("1 edited, 1 removed, 1 added, 14 kept as drafted.");
    expect(html).toContain("Patient asked for a printed summary.");
    expect(html).toContain("text-decoration:line-through");

    // The record of what changed survives signing, and a correction is compared with the version it corrects.
    await within(w, w.orgA, (q) => signNote(q, doc, nid, true));
    expect(changesOf(await within(w, w.orgA, (q) => getNote(q, nid))).filter((c) => c.kind !== "kept")).toHaveLength(3);
    const next = await within(w, w.orgA, (q) => amendNote(q, doc, nid));
    const fresh = await within(w, w.orgA, (q) => getNote(q, next));
    expect(changesOf(fresh).every((c) => c.kind === "kept")).toBe(true);
    await within(w, w.orgA, (q) => editItem(q, doc, fresh.items.at(-1)!.id, "Patient asked for a printed summary in large print."));
    const corrected = changesOf(await within(w, w.orgA, (q) => getNote(q, next))).filter((c) => c.kind !== "kept");
    expect(corrected).toEqual([
      {
        section: "plan",
        kind: "edited",
        before: "Patient asked for a printed summary.",
        after: "Patient asked for a printed summary in large print.",
        by: "Dr. Robin Vale",
      },
    ]);
  });

  it("another organisation cannot open it", async () => {
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "clinician@northgate.demo", password: DEMO_PASSWORD }),
    });
    const other = (r.headers.get("set-cookie") ?? "").split(";")[0];
    const nid = (await within(w, w.orgA, (q) => q("SELECT id FROM notes LIMIT 1")))[0].id;
    expect((await fetch(`${base}/notes/${nid}/changes`, { headers: { cookie: other } })).status).toBe(404);
  });
});
