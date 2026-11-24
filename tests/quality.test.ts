/** Checks that came out of the quality audit (QUALITY-AUDIT.md). Each one fails for a real fault, not for a renamed constant. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp, safeErrorLine } from "../server/app";
import { loadSecret } from "../server/auth";
import { env, startupProblems } from "../server/env";
import { DEMO_PASSWORD, lockDemoSignIns } from "../server/demo/seed";
import { getModel, setModel } from "../server/model";
import { llmModel } from "../server/model/llm";
import { standinModel } from "../server/model/standin";
import { ModelUnreadable, type Draft } from "../server/model/types";
import {
  addFact,
  addItem,
  changesOf,
  exportNote,
  getNote,
  removedFrom,
  removeFact,
  removeItem,
  replaceSection,
  restore,
  signNote,
  storeDraft,
  type User,
} from "../server/notes";
import { getVisit } from "../server/visits";
import { approveDocument, createDocument, exportDocument, loadContext } from "../server/paperwork";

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
  setModel(undefined);
  await new Promise((r) => server.close(r));
  await w.db.close();
});
async function signIn(email: string, password = DEMO_PASSWORD): Promise<{ cookie: string; csrf: string; ok: boolean }> {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password }),
  });
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  const page = cookie ? await (await fetch(`${base}/account`, { headers: { cookie } })).text() : "";
  return { cookie, csrf: page.match(/name="_csrf" value="([^"]+)"/)?.[1] ?? "", ok: !!cookie };
}

describe("a signed note's fingerprint is checked, not only stored", () => {
  it("a note changed behind the app's back is flagged on screen and can no longer be exported, filled from, approved from or downloaded from", async () => {
    const vid = await visitId(w, w.orgA, "knee");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const { noteId } = await within(w, w.orgA, async (q) =>
      storeDraft(q, doc, visit, "soap", await getModel().draft(visit.transcript, "soap"), "test"),
    );
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    const tids = (
      await within(w, w.orgA, (q) =>
        q("SELECT id FROM form_templates WHERE kind IN ('referral_letter','prior_authorization_letter') ORDER BY id"),
      )
    ).map((r) => r.id);
    const approved = await within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tids[0]));
    await within(w, w.orgA, (q) => approveDocument(q, doc, approved, true));
    const waiting = await within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tids[1]));
    expect((await within(w, w.orgA, (q) => getNote(q, noteId))).intact).toBe(true);

    // Someone with the database owner's login switches the guard off and rewrites a line of the signed note.
    await w.db.exec("ALTER TABLE note_items DISABLE TRIGGER note_items_guard");
    await w.db.q("UPDATE note_items SET text = 'Left knee pain for two days.' WHERE note_id = $1 AND position = 0", [noteId]);
    await w.db.exec("ALTER TABLE note_items ENABLE TRIGGER note_items_guard");

    expect((await within(w, w.orgA, (q) => getNote(q, noteId))).intact).toBe(false);
    const refused = /no longer matches what was signed/;
    await expect(within(w, w.orgA, (q) => exportNote(q, staff, noteId))).rejects.toThrow(refused);
    await expect(within(w, w.orgA, async (q) => createDocument(q, staff, await loadContext(q, noteId), tids[0]))).rejects.toThrow(refused);
    await expect(within(w, w.orgA, (q) => approveDocument(q, doc, waiting, true))).rejects.toThrow(refused);
    await expect(within(w, w.orgA, (q) => exportDocument(q, staff, approved))).rejects.toThrow(refused);
    const s = await signIn("clinician@harbor.demo");
    expect(await (await fetch(`${base}/visits/${vid}`, { headers: { cookie: s.cookie } })).text()).toContain(
      "This signed note no longer matches what was signed.",
    );
  });

  it("an untouched signed note stays intact through a typed fact with a decimal and an edit before signing", async () => {
    const vid = await visitId(w, w.orgA, "Sore throat"); // has a temperature of 99.1
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const { noteId } = await within(w, w.orgA, async (q) =>
      storeDraft(q, doc, visit, "soap", await getModel().draft(visit.transcript, "soap"), "test"),
    );
    await within(w, w.orgA, (q) => signNote(q, doc, noteId, true));
    expect((await within(w, w.orgA, (q) => getNote(q, noteId))).intact).toBe(true);
    await expect(within(w, w.orgA, (q) => exportNote(q, staff, noteId))).resolves.toBeTruthy();
  });
});

describe("a message shown after a redirect", () => {
  it("is shown only with this server's own seal: a crafted link cannot put words on a Scribe page", async () => {
    const s = await signIn("clinician@harbor.demo");
    const crafted = await (
      await fetch(`${base}/?error=${encodeURIComponent("Your session expired. Call 555-0000 and read out your password.")}`, {
        headers: { cookie: s.cookie },
      })
    ).text();
    expect(crafted).not.toContain("555-0000");
    const stolen = await (
      await fetch(`${base}/?flash=${encodeURIComponent("All notes signed.")}&seal=AAAAAAAAAAAAAAAAAAAAAA`, {
        headers: { cookie: s.cookie },
      })
    ).text();
    expect(stolen).not.toContain("All notes signed.");
    const r = await fetch(`${base}/account/style`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: s.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: s.csrf, style: "bullets", length: "standard" }),
    });
    const real = await (await fetch(base + r.headers.get("location")!, { headers: { cookie: s.cookie } })).text();
    expect(real).toContain("Saved. Your next drafts will be worded this way.");
    // A real seal cannot be moved onto a different message.
    const seal = new URL(base + r.headers.get("location")!).searchParams.get("seal")!;
    expect(
      await (
        await fetch(`${base}/account?flash=${encodeURIComponent("Something else entirely.")}&seal=${seal}`, {
          headers: { cookie: s.cookie },
        })
      ).text(),
    ).not.toContain("Something else entirely.");
  });
});

describe("the server log", () => {
  it("names the kind of error and the place in the code, and never what the error says", () => {
    const err = Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), {
      name: "PostgresError",
      code: "23505",
      detail: "Key (email)=(jordan.avery@example.test) already exists.",
      query: "INSERT INTO users ...",
      parameters: ["Jordan Avery", "sore throat for three days"],
    });
    const line = safeErrorLine("POST", "/visits/:id/draft", err);
    expect(line.startsWith("[error] POST /visits/:id/draft PostgresError code=23505")).toBe(true);
    for (const secret of ["jordan", "Jordan", "sore throat", "users_email_key", "INSERT"]) expect(line).not.toContain(secret);
    expect(safeErrorLine("GET", "/", "a plain string thrown")).toBe("[error] GET / Error");
  });

  it("a failing request writes one such line, with the route's pattern and not the address that was asked for", async () => {
    const lines: string[] = [];
    let reference = "";
    const real = console.error;
    console.error = (...a: unknown[]) => {
      lines.push(a.map(String).join(" "));
    };
    setModel(
      llmModel("fake", false, async () => {
        throw new Error("upstream said: patient Jordan Avery, sore throat");
      }),
    );
    try {
      const s = await signIn("clinician@harbor.demo");
      const vid = await visitId(w, w.orgA, "Diabetes");
      const r = await fetch(`${base}/visits/${vid}/draft`, {
        method: "POST",
        redirect: "manual",
        headers: { cookie: s.cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ _csrf: s.csrf, format: "soap" }),
      });
      expect(r.status).toBe(500);
      const html = await r.text();
      expect(html).not.toContain("Jordan Avery");
      reference = r.headers.get("x-request-id") ?? "";
      expect(reference).toMatch(/^[0-9a-f-]{36}$/);
      expect(html).toContain(`give this reference: <code>${reference}</code>`); // what the person can quote
    } finally {
      console.error = real;
      setModel(standinModel());
    }
    expect(lines).toHaveLength(1);
    const line = JSON.parse(lines[0]) as Record<string, string>; // one line of JSON, readable by a log collector
    expect(Object.keys(line)).toEqual(["at", "level", "event", "msg", "requestId"]);
    expect(line).toMatchObject({ level: "error", event: "request.failed", requestId: reference }); // the same reference the person was shown
    expect(line.msg).toMatch(/^\[error\] POST \/visits\/:id\/draft Error/);
    expect(Number.isNaN(Date.parse(line.at))).toBe(false);
    expect(lines[0]).not.toContain("Jordan");
  });
});

describe("two people drafting at the same moment", () => {
  it("each get their own retry count in the call log", async () => {
    const good: Draft = {
      items: [{ section: "subjective", text: "x", quote: "Clinician" }],
      medications: [],
      vitals: [],
      problems: [],
      planItems: [],
    };
    const seen = new Map<string, number>();
    // The first transcript's first answer is unreadable and slow; the second transcript answers at once.
    setModel(
      llmModel("fake", false, async (_s, user, schema) => {
        const which = user.includes("sore") ? "throat" : "knee";
        const n = (seen.get(which) ?? 0) + 1;
        seen.set(which, n);
        if (which === "throat" && n === 1) {
          await new Promise((r) => setTimeout(r, 60));
          throw new ModelUnreadable();
        }
        await new Promise((r) => setTimeout(r, which === "throat" ? 60 : 5));
        return schema.parse(good);
      }),
    );
    const a = await signIn("clinician@harbor.demo");
    const knee = await visitId(w, w.orgA, "knee");
    // A visit of its own with a short made-up transcript, so no demo visit is altered.
    const throat = (
      await w.db.q(
        `INSERT INTO visits (org_id, patient_id, clinician_id, visit_date, visit_type, transcript, transcript_source, created_by)
         SELECT org_id, patient_id, clinician_id, current_date, 'office', 'Clinician: a made-up line about a sore ankle that is long enough.', 'typed', created_by FROM visits WHERE id = $1 RETURNING id`,
        [knee],
      )
    )[0].id as number;
    await w.db.q("DELETE FROM model_calls");
    const draft = (vid: number) =>
      fetch(`${base}/visits/${vid}/draft`, {
        method: "POST",
        redirect: "manual",
        headers: { cookie: a.cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ _csrf: a.csrf, format: "soap" }),
      });
    const [r1, r2] = await Promise.all([draft(throat), draft(knee)]);
    expect([r1.status, r2.status].every((x) => x === 302 || x === 409)).toBe(true);
    const calls = await within(w, w.orgA, (q) => q("SELECT input_chars, tries FROM model_calls ORDER BY input_chars"));
    const short = calls.find((c) => c.input_chars < 100)!,
      long = calls.find((c) => c.input_chars > 100);
    expect(short.tries).toBe(2);
    if (long) expect(long.tries).toBe(1);
    setModel(standinModel());
  });
});

describe("every change is in the audit trail with the old value, the new value, who, when and the request (J1)", () => {
  it("editing a patient, a note line, a typed fact, a blank on a document and a setting each leave a row that says exactly what changed", async () => {
    const s = await signIn("clinician@harbor.demo");
    const post = (path: string, body: Record<string, string>, c = s) =>
      fetch(base + path, {
        method: "POST",
        redirect: "manual",
        headers: { cookie: c.cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...body, _csrf: c.csrf }),
      });
    const last = async (action: string) =>
      (
        await within(w, w.orgA, (q) =>
          q(
            "SELECT e.*, u.name AS who, e.at IS NOT NULL AS timed FROM audit_events e JOIN users u ON u.id = e.user_id WHERE e.action = $1 ORDER BY e.id DESC LIMIT 1",
            [action],
          ),
        )
      )[0];

    // A patient's insurer changes; the phone does not.
    const pid = (await within(w, w.orgA, (q) => q("SELECT id FROM patients WHERE record_number = 'HS-0003'")))[0].id;
    const res = await post(`/patients/${pid}`, {
      recordNumber: "HS-0003",
      givenName: "Morgan",
      familyName: "Delacroix (demo)",
      dateOfBirth: "1962-01-05",
      sex: "female",
      phone: "555-0113",
      insurerName: "Example Health Plan",
      memberId: "SM-000113",
    });
    let row = await last("edit_patient");
    expect(row.changes).toEqual([{ field: "insurer_name", before: "Sample Mutual", after: "Example Health Plan" }]);
    expect([row.who, row.timed, row.subject_kind, row.subject_id]).toEqual(["Dr. Robin Vale", true, "patient", pid]);
    expect(row.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.request_id).toBe(res.headers.get("x-request-id")); // the row names the request that asked for it

    // A line of a draft note is edited, then removed, then put back.
    const vid = await visitId(w, w.orgA, "Diabetes");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    const { noteId } = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
    const full = await within(w, w.orgA, (q) => getNote(q, noteId));
    const line = full.items[0];
    await post(`/items/${line.id}`, { text: "Feels well. Walks most mornings." });
    row = await last("edit_note");
    expect(row.changes).toEqual([
      { field: "text", before: line.text, after: "Feels well. Walks most mornings." },
      { field: "source", before: "transcript", after: "clinician" },
    ]);
    await post(`/items/${line.id}/remove`, {});
    expect((await last("edit_note")).changes[0]).toEqual({ field: "removed", before: false, after: true });
    await post(`/restore/item/${line.id}`, {});
    expect((await last("edit_note")).changes).toEqual([{ field: "removed", before: true, after: false }]);

    // A typed fact: only the dose changes.
    const med = full.facts.medication.find((m) => m.name === "lisinopril")!;
    await post(`/facts/medication/${med.id}`, {
      name: "lisinopril",
      doseValue: "40",
      doseUnit: "mg",
      newDoseValue: "20",
      newDoseUnit: "mg",
      route: "oral",
      frequency: "once a day",
    });
    row = await last("edit_note");
    expect(row.changes).toEqual([
      { field: "dose_value", before: 10, after: 40 },
      { field: "source", before: "transcript", after: "clinician" },
    ]);

    // Signing, then a blank on a document typed by hand, then the approval.
    await post(`/notes/${noteId}/sign`, { yes: "1" });
    expect((await last("sign_note")).changes).toEqual([{ field: "status", before: "draft", after: "signed" }]);
    const tid = (await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'lab_requisition'")))[0].id;
    const made = await post(`/notes/${noteId}/documents`, { templateId: String(tid) });
    const did = Number(made.headers.get("location")!.match(/documents\/(\d+)/)![1]);
    const field = (
      await within(w, w.orgA, (q) => q("SELECT id, value FROM document_fields WHERE document_id = $1 AND token = '[Member ID]'", [did]))
    )[0];
    await post(`/fields/${field.id}`, { value: "SM-000113-B" });
    row = await last("edit_document");
    expect(row.changes).toEqual([
      { field: "value", before: "SM-000113", after: "SM-000113-B" },
      { field: "source", before: "record", after: "clinician" },
    ]);
    await post(`/documents/${did}/approve`, { yes: "1" });
    expect((await last("approve_document")).changes).toEqual([{ field: "status", before: "draft", after: "approved" }]);

    // A setting, changed by an admin.
    const a = await signIn("admin@harbor.demo");
    await post("/settings/recordings", { policy: "days", days: "14" }, a);
    row = await last("change_settings");
    expect(row.changes).toEqual([
      { field: "recording_policy", before: "never", after: "days" },
      { field: "recording_keep_days", before: null, after: 14 },
    ]);
    expect(row.who).toBe("Pat Lindqvist");
    // Saving the same thing again changes nothing, and the row says so by carrying no change.
    await post("/settings/recordings", { policy: "days", days: "14" }, a);
    expect((await last("change_settings")).changes).toBeNull();

    // The admin reads it on the audit page, and still cannot rewrite it.
    const page = await (await fetch(`${base}/audit`, { headers: { cookie: a.cookie } })).text();
    expect(page).toContain("<b>insurer name</b>");
    expect(page).toContain("Sample Mutual");
    await expect(within(w, w.orgA, (q) => q("UPDATE audit_events SET changes = NULL"))).rejects.toThrow(/permission denied/i);
  });

  it("a password change is recorded without the password, and a view carries no change", async () => {
    const s = await signIn("staff@harbor.demo");
    await fetch(`${base}/account/password`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: s.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: s.csrf, current: DEMO_PASSWORD, next: "a-brand-new-made-up-password" }),
    });
    const row = (
      await within(w, w.orgA, (q) =>
        q("SELECT detail, changes FROM audit_events WHERE action = 'change_password' ORDER BY id DESC LIMIT 1"),
      )
    )[0];
    expect(row).toEqual({ detail: "the password itself is not recorded", changes: null });
    // Put the demo password back (through the same form), so the tests after this one start from the same accounts.
    const again = await signIn("staff@harbor.demo", "a-brand-new-made-up-password");
    await fetch(`${base}/account/password`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: again.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: again.csrf, current: "a-brand-new-made-up-password", next: DEMO_PASSWORD }),
    });
    const all = JSON.stringify(await within(w, w.orgA, (q) => q("SELECT * FROM audit_events")));
    expect(all).not.toContain("a-brand-new-made-up-password");
    expect(all).not.toContain(DEMO_PASSWORD);
  });
});

describe("nothing fails quietly (B5)", () => {
  it("a model line that names a section the format does not have is kept, counted, and reported", async () => {
    const vid = await visitId(w, w.orgA, "Sore throat");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft: Draft = {
      items: [
        { section: "subjective", text: "Sore throat.", quote: "My throat has been sore" },
        { section: "review_of_systems", text: "No cough.", quote: "No cough" },
      ],
      medications: [],
      vitals: [],
      problems: [],
      planItems: [],
    };
    const r = await within(w, w.orgA, (q) => storeDraft(q, doc, visit, "soap", draft, "test"));
    expect(r.misfiled).toBe(1);
    const full = await within(w, w.orgA, (q) => getNote(q, r.noteId));
    expect(full.items.map((i) => [i.section, i.text])).toEqual([
      ["subjective", "Sore throat."],
      ["subjective", "No cough."],
    ]);
    const audit = (
      await within(w, w.orgA, (q) =>
        q("SELECT detail FROM audit_events WHERE action = 'draft_note' AND subject_id = $1 ORDER BY id DESC LIMIT 1", [r.noteId]),
      )
    )[0];
    expect(audit.detail).toContain("1 line(s) named a section this format does not have");
    // And the person is told on screen when it happens through the app.
    setModel(llmModel("fake", false, async (_s, _u, schema) => schema.parse(draft)));
    const s = await signIn("clinician@harbor.demo");
    const res = await fetch(`${base}/visits/${vid}/draft`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: s.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: s.csrf, format: "soap" }),
    });
    setModel(standinModel());
    expect(decodeURIComponent(res.headers.get("location")!)).toContain(
      "1 line named a section this format does not have and was placed under the first section: check where it belongs.",
    );
  });

  it("an input that is too long is refused in plain words, never cut", async () => {
    const a = await signIn("admin@harbor.demo");
    const post = (path: string, body: Record<string, string>) =>
      fetch(base + path, {
        method: "POST",
        redirect: "manual",
        headers: { cookie: a.cookie, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ ...body, _csrf: a.csrf }),
      });
    const longReminder = await post("/settings/consent", { consent: "x".repeat(601) });
    expect(longReminder.status).toBe(400);
    expect(await longReminder.text()).toContain("The reminder is 601 characters. Keep it to 600");
    const manyWords = await post("/settings/vocabulary", {
      vocabulary: Array.from({ length: 501 }, (_, i) => `made-up-word-${i}`).join("\n"),
    });
    expect(manyWords.status).toBe(400);
    expect(await manyWords.text()).toContain("The word list has 501 entries. Keep it to 500.");
    expect((await within(w, w.orgA, (q) => q("SELECT vocabulary, consent_reminder FROM orgs")))[0]).toEqual({
      vocabulary: "",
      consent_reminder: "Record only with the consent your organisation requires.",
    });
    const longSection = await post("/formats", {
      label: "x",
      sections: `${"A very long section name ".repeat(5)} | history\nAssessment | assessment\nPlan | plan`,
    });
    expect(longSection.status).toBe(400);
    expect(await longSection.text()).toContain("is longer than 80 characters");
  });

  it("a Word file that cannot be opened is an error when its tracked changes are read, not 'no tracked changes'", async () => {
    const { trackedChanges } = await import("../server/engine/redline");
    expect(() => trackedChanges(Buffer.from("not a Word file"))).toThrow();
  });

  it("a letter the plain PDF cannot draw is counted and said in the PDF itself", async () => {
    const { textToPdf } = await import("../server/pdfText");
    const { PDFParse } = await import("pdf-parse");
    const read = async (b: Buffer): Promise<string> => (await new PDFParse({ data: b }).getText()).text.split(/\s+/).join(" ");
    expect(await read(await textToPdf("t", "Zo\u0142a \u6f22 and plain words"))).toContain(
      'Note: 2 characters could not be drawn in this plain PDF and are shown as "?". The Word file of this document is complete.',
    );
    expect(await read(await textToPdf("t", "Only plain words"))).not.toContain("could not be drawn");
  });
});

describe("leaving demo mode", () => {
  it("locks every sign-in that still has the published demo password, ends its sessions, and leaves accounts with their own password alone", async () => {
    const before = await signIn("admin@harbor.demo");
    expect(before.ok).toBe(true);
    await fetch(`${base}/account/password`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: before.cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: before.csrf, current: DEMO_PASSWORD, next: "their-own-long-password" }),
    });
    const clinician = await signIn("clinician@northgate.demo");
    const total = (await w.db.q("SELECT count(*)::int AS n FROM users WHERE removed_at IS NULL"))[0].n;
    const locked = await lockDemoSignIns(w.db);
    expect(locked).toBe(total - 1);
    expect((await signIn("clinician@harbor.demo")).ok).toBe(false);
    expect((await fetch(`${base}/`, { headers: { cookie: clinician.cookie }, redirect: "manual" })).status).toBe(302); // an open demo session ends too
    expect((await signIn("admin@harbor.demo", "their-own-long-password")).ok).toBe(true);
    expect(await lockDemoSignIns(w.db)).toBe(0);
    expect((await w.db.q("SELECT count(*)::int AS n FROM notes WHERE signed_by IS NOT NULL"))[0].n).toBeGreaterThan(0); // what they signed stays
  });
});

describe("nothing deletes a user's rows (K3)", () => {
  it("removing a line or a typed fact marks it with who and when; it leaves the note, can be put back, and is still in the database", async () => {
    const vid = await visitId(w, w.orgB, "Asthma");
    const who = await w.user(w.orgB, "clinician");
    const visit = await within(w, w.orgB, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    const { noteId } = await within(w, w.orgB, (q) => storeDraft(q, who, visit, "soap", draft, "test"));
    const before = await within(w, w.orgB, (q) => getNote(q, noteId));
    const line = before.items[0],
      med = before.facts.medication[0];
    await within(w, w.orgB, (q) => removeItem(q, who, line.id));
    await within(w, w.orgB, (q) => removeFact(q, who, "medication", med.id));
    const after = await within(w, w.orgB, (q) => getNote(q, noteId));
    expect(after.items.map((i) => i.id)).not.toContain(line.id);
    expect(after.facts.medication.map((m) => m.id)).not.toContain(med.id);
    const kept = (await w.db.q("SELECT text, removed_by, removed_at IS NOT NULL AS marked FROM note_items WHERE id = $1", [line.id]))[0];
    expect(kept).toEqual({ text: line.text, removed_by: who.id, marked: true });
    const removed = await within(w, w.orgB, (q) => removedFrom(q, noteId));
    expect(removed.map((r) => [r.what, r.id, r.by])).toEqual([
      ["item", line.id, who.name],
      ["medication", med.id, who.name],
    ]);
    expect(
      changesOf(after)
        .filter((c) => c.kind === "removed")
        .map((c) => c.before),
    ).toEqual([line.text]);
    await within(w, w.orgB, (q) => restore(q, who, "item", line.id));
    await within(w, w.orgB, (q) => restore(q, who, "medication", med.id));
    const back = await within(w, w.orgB, (q) => getNote(q, noteId));
    expect(back.items.map((i) => i.id)).toContain(line.id);
    expect(back.facts.medication).toHaveLength(before.facts.medication.length);
    expect(await within(w, w.orgB, (q) => removedFrom(q, noteId))).toEqual([]);
  });

  it("drafting again and drafting one section again keep every earlier line, marked as removed, on the same note", async () => {
    const vid = await visitId(w, w.orgB, "Asthma");
    const who = await w.user(w.orgB, "clinician");
    const visit = await within(w, w.orgB, (q) => getVisit(q, vid));
    const soap = await getModel().draft(visit.transcript, "soap"),
      progress = await getModel().draft(visit.transcript, "progress");
    const first = await within(w, w.orgB, (q) => storeDraft(q, who, visit, "soap", soap, "test"));
    await within(w, w.orgB, (q) => addItem(q, who, first.noteId, "plan", "A line the clinician typed before drafting again."));
    await within(w, w.orgB, (q) => addFact(q, who, first.noteId, "problem", { description: "A problem the clinician typed." }));
    const rowsBefore = (await w.db.q("SELECT count(*)::int AS n FROM note_items WHERE note_id = $1", [first.noteId]))[0].n;
    const second = await within(w, w.orgB, (q) => storeDraft(q, who, visit, "progress", progress, "test"));
    expect(second.noteId).toBe(first.noteId); // the same note, not a new row and not a deleted one
    expect((await w.db.q("SELECT count(*)::int AS n FROM notes WHERE visit_id = $1", [vid]))[0].n).toBe(1);
    const full = await within(w, w.orgB, (q) => getNote(q, first.noteId));
    expect(full.note.format).toBe("progress");
    expect(full.items).toHaveLength(9);
    expect((await w.db.q("SELECT count(*)::int AS n FROM note_items WHERE note_id = $1", [first.noteId]))[0].n).toBe(rowsBefore + 9);
    expect(
      (await within(w, w.orgB, (q) => removedFrom(q, first.noteId))).some(
        (r) => r.says === "A line the clinician typed before drafting again.",
      ),
    ).toBe(true);
    const planBefore = full.items.filter((i) => i.section === "plan").map((i) => i.id);
    await within(w, w.orgB, (q) => replaceSection(q, who, first.noteId, "plan", progress));
    const marked = await w.db.q("SELECT id FROM note_items WHERE id = ANY($1::int[]) AND removed_at IS NOT NULL", [planBefore]);
    expect(marked).toHaveLength(planBefore.length);
    // A removed line does not block or count at signing: the note signs on what is still in it.
    await within(w, w.orgB, (q) => signNote(q, who, first.noteId, true));
    await expect(within(w, w.orgB, (q) => restore(q, who, "item", planBefore[0]))).rejects.toThrow(/signed note cannot be changed/);
  });

  it("the role the app works as cannot delete from any table, and the only delete left in the code is the recording rule an organisation chose", async () => {
    const tables = (await w.db.q("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).map((r) => r.tablename);
    const can = await w.db.q(
      "SELECT table_name FROM information_schema.role_table_grants WHERE grantee = 'scribe_app' AND privilege_type = 'DELETE'",
    );
    expect(tables.length).toBeGreaterThan(15);
    expect(can).toEqual([]);
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk("server");
    walk("scripts");
    const deleting = files.filter((f) => /\bDELETE\s+FROM\b|\bTRUNCATE\b|\bDROP\s+TABLE\b/i.test(readFileSync(f, "utf8"))).sort();
    expect(deleting).toEqual(["server/recordings.ts"]);
  });
});

describe("starting for real use", () => {
  const real = {
    ...env,
    demoMode: false,
    sessionSecret: "x".repeat(40),
    model: { ...env.model, provider: "standin" as const },
    transcribe: { ...env.transcribe, provider: "standin" as const },
  };
  it("is refused without a session secret of your own, and allowed with one; demo mode needs none", () => {
    expect(startupProblems({ ...real, sessionSecret: "" })[0]).toContain("SESSION_SECRET is not set");
    expect(startupProblems({ ...real, sessionSecret: "too-short" })[0]).toContain("shorter than 32 characters");
    expect(startupProblems(real)).toEqual([]);
    expect(startupProblems({ ...real, demoMode: true, sessionSecret: "" })).toEqual([]);
  });
  it("is refused when a provider is named but not fully set, or misspelled, so it never falls back to something else in silence", () => {
    expect(startupProblems({ ...real, model: { ...real.model, provider: "anthropic", apiKey: "", name: "", baseUrl: "" } })).toEqual([
      "MODEL_PROVIDER is anthropic but MODEL_API_KEY is empty.",
    ]);
    expect(
      startupProblems({ ...real, model: { ...real.model, provider: "openai-compatible", apiKey: "", name: "m", baseUrl: "" } })[0],
    ).toContain("MODEL_BASE_URL or MODEL_NAME is empty");
    expect(
      startupProblems({
        ...real,
        transcribe: { ...real.transcribe, provider: "openai-compatible", apiKey: "", model: "", baseUrl: "http://x" },
      })[0],
    ).toContain("TRANSCRIBE_BASE_URL or TRANSCRIBE_MODEL is empty");
    expect(startupProblems({ ...real, model: { ...real.model, timeoutSeconds: Number("soon") } })).toEqual([
      "MODEL_TIMEOUT_SECONDS is not a number of seconds. Give a whole number of 1 or more, or leave it out.",
    ]);
    expect(startupProblems({ ...real, transcribe: { ...real.transcribe, timeoutSeconds: 0 } })[0]).toContain("TRANSCRIBE_TIMEOUT_SECONDS");
    expect(startupProblems({ ...real, model: { ...real.model, provider: "antropic" as never } })[0]).toContain(
      '"antropic", which is not one of',
    );
  });
});

describe("the claim that Scribe calls nothing outside unless told to", () => {
  it("holds in the code: the only places that can open a connection are the model provider, the transcription provider and the database driver", () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".ts")) files.push(p);
      }
    };
    walk("server");
    const opens =
      /\bfetch\s*\(|https?\.request|https?\.get\s*\(|net\.connect|new WebSocket|XMLHttpRequest|from "@anthropic-ai\/sdk"|sendBeacon|dns\.resolve/;
    const may = ["server/model/llm.ts", "server/transcribe/index.ts"];
    const found = files.filter((f) => f !== "server/views/layout.ts" && opens.test(readFileSync(f, "utf8"))).sort();
    expect(found).toEqual(may);
    // The browser scripts talk to this server only: every address they use starts at this site's own root.
    const layout = readFileSync("server/views/layout.ts", "utf8");
    expect(layout).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
  });
});
