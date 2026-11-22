/**
 * M1: THE MAIN SCREENS HAVE NO SERIOUS ACCESSIBILITY FAILURE THAT A MACHINE CAN FIND.
 *
 * Every main screen is fetched from the running app as the person who uses it and checked with the axe
 * rules. What this covers: the structure of the page (labels on every field, names on every button and
 * link, headings, tables, language, landmarks, duplicate ids). What it cannot cover, because the check
 * runs without a real browser: colour contrast, focus order as seen, and anything about layout or width.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import axe from "axe-core";
import { JSDOM } from "jsdom";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";

let w: World, server: Server, base: string, vid: number, noteId: number, docId: number, patientId: number, templateId: number;
const cookies: Record<string, { cookie: string; csrf: string }> = {};

async function signIn(email: string): Promise<void> {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
  });
  const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  const csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
  cookies[email] = { cookie, csrf };
}
const post = (email: string, path: string, body: Record<string, string>): Promise<Response> =>
  fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookies[email].cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, _csrf: cookies[email].csrf }),
  });

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  for (const email of ["clinician@harbor.demo", "admin@harbor.demo"]) await signIn(email);
  // A visit worked all the way through, so the pages are checked with real content on them: a draft, then a signed note, then a document.
  vid = await visitId(w, w.orgA, "knee");
  expect((await post("clinician@harbor.demo", `/visits/${vid}/draft`, { format: "soap" })).status).toBe(302);
  const ids = await within(w, w.orgA, async (q) => ({
    note: (await q("SELECT id FROM notes WHERE visit_id = $1", [vid]))[0].id as number,
    patient: (await q("SELECT patient_id FROM visits WHERE id = $1", [vid]))[0].patient_id as number,
    template: (await q("SELECT id FROM form_templates WHERE kind = 'referral_letter' ORDER BY id LIMIT 1"))[0].id as number,
  }));
  noteId = ids.note;
  patientId = ids.patient;
  templateId = ids.template;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

/** The serious and critical failures axe finds on one page, as short lines. */
async function failures(email: string | null, path: string): Promise<string[]> {
  const res = await fetch(base + path, { headers: email ? { cookie: cookies[email].cookie } : {}, redirect: "manual" });
  expect(res.status, path).toBe(200);
  const dom = new JSDOM(await res.text(), { runScripts: "outside-only", pretendToBeVisual: true });
  const doc = dom.window.document;
  const loose = [...doc.querySelectorAll("label")]
    .filter((l) => !l.control)
    .map((l) => `${path}: a label tied to no field: ${l.textContent}`);
  const jumps = [...doc.querySelectorAll("[tabindex]")]
    .filter((e) => Number(e.getAttribute("tabindex")) > 0)
    .map((e) => `${path}: tab order forced: ${e.outerHTML.slice(0, 80)}`);
  dom.window.eval(axe.source);
  const results = await (dom.window as unknown as { axe: typeof axe }).axe.run(dom.window.document, {
    rules: { "color-contrast": { enabled: false } }, // needs a real browser to measure
  });
  dom.window.close();
  return [
    ...loose,
    ...jumps,
    ...results.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .flatMap((v) => v.nodes.map((n) => `${path}: ${v.id} (${v.impact}) ${n.html.slice(0, 120)}`)),
  ];
}

describe("the main screens, checked with the axe rules", () => {
  it("the check can fail: a field with no label and a button with no name are caught", async () => {
    const dom = new JSDOM(
      `<!doctype html><html lang="en"><head><title>t</title></head><body><main><h1>x</h1><input type="text"><button></button></main></body></html>`,
      {
        runScripts: "outside-only",
      },
    );
    dom.window.eval(axe.source);
    const r = await (dom.window as unknown as { axe: typeof axe }).axe.run(dom.window.document);
    expect(r.violations.map((v) => v.id)).toEqual(expect.arrayContaining(["label", "button-name"]));
  });

  it("signed out: the sign-in page", async () => {
    expect(await failures(null, "/login")).toEqual([]);
  });

  it("a clinician: visits, a new visit, a visit with a draft, patients, a patient, the account page, what changed, the print view", async () => {
    const found: string[] = [];
    for (const path of [
      "/",
      "/visits/new",
      `/visits/${vid}`,
      "/patients",
      `/patients/${patientId}`,
      "/account",
      `/notes/${noteId}/changes`,
      `/notes/${noteId}/print`,
    ])
      found.push(...(await failures("clinician@harbor.demo", path)));
    expect(found).toEqual([]);
  });

  it("a clinician: the visit once signed, with codes suggested and a document to review", async () => {
    expect((await post("clinician@harbor.demo", `/notes/${noteId}/sign`, { yes: "1" })).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT status FROM notes WHERE id = $1", [noteId])))[0].status).toBe("signed");
    expect((await post("clinician@harbor.demo", `/notes/${noteId}/codes`, {})).status).toBe(302);
    expect((await post("clinician@harbor.demo", `/notes/${noteId}/documents`, { templateId: String(templateId) })).status).toBe(302);
    docId = (await within(w, w.orgA, (q) => q("SELECT id FROM documents WHERE note_id = $1", [noteId])))[0].id;
    const found: string[] = [];
    for (const path of [`/visits/${vid}`, `/documents/${docId}`]) found.push(...(await failures("clinician@harbor.demo", path)));
    expect(found).toEqual([]);
  });

  it("an admin: templates, one template, people, settings, note formats, model use, the audit trail", async () => {
    const found: string[] = [];
    for (const path of ["/templates", `/templates/${templateId}`, "/team", "/settings", "/formats", "/model-use", "/audit"])
      found.push(...(await failures("admin@harbor.demo", path)));
    expect(found).toEqual([]);
  });
});
