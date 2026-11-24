/** Changing a password, a patient, a visit and a typed fact: what is allowed, what is refused, and what gets recorded. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { getModel } from "../server/model";
import { editFact, getNote, signNote, storeDraft, type User } from "../server/notes";
import { editVisit, getVisit } from "../server/visits";

let w: World, server: Server, base: string, doc: User, staff: User;

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

async function client(email: string, password = DEMO_PASSWORD) {
  let cookie = "",
    csrf = "";
  const take = (r: Response): void => {
    const c = r.headers.get("set-cookie");
    if (c) cookie = c.split(";")[0];
  };
  const get = (path: string) => fetch(base + path, { headers: { cookie }, redirect: "manual" });
  const token = async (): Promise<void> => {
    csrf = (await (await get("/account")).text()).match(/name="_csrf" value="([^"]+)"/)?.[1] ?? "";
  };
  const post = async (path: string, body: Record<string, string>) => {
    const r = await fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...body, _csrf: csrf }),
    });
    take(r);
    return r;
  };
  take(await post("/login", { email, password }));
  await token();
  return { get, post, token, signedIn: async () => (await get("/")).status === 200 };
}
const said = (r: Response): string => decodeURIComponent(r.headers.get("location") ?? "");

describe("changing your own password", () => {
  it("needs the current password and a long enough new one; then the old one stops working and other devices are signed out", async () => {
    const here = await client("staff@harbor.demo"),
      other = await client("staff@harbor.demo");
    expect(said(await here.post("/account/password", { current: "wrong-password", next: "a-new-made-up-password" }))).toContain(
      "current password is not right",
    );
    expect(said(await here.post("/account/password", { current: DEMO_PASSWORD, next: "short" }))).toContain("at least 10 characters");
    expect(await other.signedIn()).toBe(true);
    const ok = await here.post("/account/password", { current: DEMO_PASSWORD, next: "a-new-made-up-password" });
    expect(said(ok)).toContain("Password changed");
    expect(await here.signedIn()).toBe(true); // this browser carries on
    expect(await other.signedIn()).toBe(false); // every other session ended
    expect(await (await client("staff@harbor.demo")).signedIn()).toBe(false); // the old password no longer works
    expect(await (await client("staff@harbor.demo", "a-new-made-up-password")).signedIn()).toBe(true);
    const audit = await within(w, w.orgA, (q) => q("SELECT user_id FROM audit_events WHERE action = 'change_password'"));
    expect(audit).toEqual([{ user_id: staff.id }]);
  });
});

describe("editing a patient", () => {
  it("is checked against the contract, recorded, and never reaches another organisation's patient", async () => {
    const c = await client("clinician@harbor.demo");
    const mine = (await within(w, w.orgA, (q) => q("SELECT id FROM patients WHERE record_number = 'HS-0001'")))[0].id;
    const theirs = (await within(w, w.orgB, (q) => q("SELECT id FROM patients LIMIT 1")))[0].id;
    const body = {
      recordNumber: "HS-0001",
      givenName: "Jordan",
      familyName: "Avery (demo)",
      dateOfBirth: "1984-03-12",
      sex: "female",
      phone: "555-0999",
      insurerName: "Sample Mutual",
      memberId: "SM-000999",
    };
    expect((await c.post(`/patients/${mine}`, { ...body, dateOfBirth: "12 March 1984" })).status).toBe(400);
    expect((await c.post(`/patients/${mine}`, body)).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT phone, insurer_name, member_id FROM patients WHERE id = $1", [mine])))[0]).toEqual({
      phone: "555-0999",
      insurer_name: "Sample Mutual",
      member_id: "SM-000999",
    });
    expect((await c.post(`/patients/${theirs}`, body)).status).toBe(404);
    expect((await w.db.q("SELECT phone FROM patients WHERE id = $1", [theirs]))[0].phone).toBe("555-0211");
    expect(await within(w, w.orgA, (q) => q("SELECT subject_id FROM audit_events WHERE action = 'edit_patient'"))).toEqual([
      { subject_id: mine },
    ]);
    expect((await (await client("admin@harbor.demo")).post(`/patients/${mine}`, body)).status).toBe(403);
  });
});

describe("editing a visit", () => {
  it("lets the details change until a note is signed, and the transcript only while no note exists", async () => {
    const vid = await visitId(w, w.orgA, "Sore throat");
    const before = await within(w, w.orgA, (q) => getVisit(q, vid));
    const details = { clinicianId: doc.id, visitDate: "2026-12-02", visitType: "urgent", reason: "Sore throat and fever" };
    await within(w, w.orgA, (q) =>
      editVisit(q, staff, vid, { ...details, transcript: `${before.transcript}\nPatient: One more made-up line.` }),
    );
    let v = await within(w, w.orgA, (q) => getVisit(q, vid));
    expect(v).toMatchObject({ visit_date: "2026-12-02", visit_type: "urgent", reason: "Sore throat and fever" });
    expect(v.transcript.endsWith("One more made-up line.")).toBe(true);
    await expect(within(w, w.orgA, (q) => editVisit(q, staff, vid, { ...details, visitDate: "tomorrow" }))).rejects.toThrow(/YYYY-MM-DD/);
    await expect(within(w, w.orgA, (q) => editVisit(q, staff, vid, { ...details, clinicianId: staff.id }))).rejects.toThrow(
      /Pick a clinician/,
    );

    // The transcript was edited above, so the stand-in has no recording for it. A draft that a model could have returned:
    const draft = {
      items: [{ section: "subjective", text: "One more line.", quote: "One more made-up line." }],
      medications: [],
      vitals: [],
      problems: [],
      planItems: [],
    };
    const { noteId } = await within(w, w.orgA, (q) => storeDraft(q, doc, v, "soap", draft, "test"));
    await expect(
      within(w, w.orgA, (q) => editVisit(q, staff, vid, { ...details, transcript: "Patient: something else entirely." })),
    ).rejects.toThrow(/transcript cannot be changed once a note has been drafted/);
    await within(w, w.orgA, (q) => editVisit(q, staff, vid, { ...details, reason: "Sore throat" })); // details still can
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    await expect(within(w, w.orgA, (q) => editVisit(q, staff, vid, { ...details, reason: "changed after signing" }))).rejects.toThrow(
      /signed note. Its details can no longer be changed/,
    );
    v = await within(w, w.orgA, (q) => getVisit(q, vid));
    expect(v.reason).toBe("Sore throat");
    const html = await (await (await client("clinician@harbor.demo")).get(`/visits/${vid}`)).text();
    expect(html).not.toContain("Edit visit details");
  });
});

describe("editing a typed fact in place", () => {
  it("makes it the clinician's own entry, keeps the words first said, checks the contract, and is refused after signing", async () => {
    const vid = await visitId(w, w.orgA, "knee");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    const { noteId } = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
    const med = (await within(w, w.orgA, (q) => getNote(q, noteId))).facts.medication[0];
    expect(med).toMatchObject({ name: "naproxen", source: "transcript" });
    await expect(within(w, w.orgA, (q) => editFact(q, staff, "medication", med.id, { name: "naproxen" }))).rejects.toThrow(
      /Only a clinician/,
    );
    await expect(
      within(w, w.orgA, (q) => editFact(q, doc, "medication", med.id, { name: "naproxen", doseValue: "a lot" })),
    ).rejects.toThrow(/Current dose/);
    await within(w, w.orgA, (q) =>
      editFact(q, doc, "medication", med.id, {
        name: "naproxen",
        doseValue: "250",
        doseUnit: "mg",
        route: "oral",
        frequency: "twice a day with food",
      }),
    );
    const after = (await within(w, w.orgA, (q) => getNote(q, noteId))).facts.medication[0];
    expect(after).toMatchObject({
      id: med.id,
      source: "clinician",
      source_start: null,
      frequency: "twice a day with food",
      as_said: med.as_said,
    });
    expect(Number(after.dose_value)).toBe(250);
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    await expect(within(w, w.orgA, (q) => editFact(q, doc, "medication", med.id, { name: "other" }))).rejects.toThrow(
      /signed note cannot be changed/,
    );
  });
});
