/** The running app, over HTTP: sign-in, the form token, the wall as a signed-in person meets it, and the audit trail. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { MAX_PER_PAIR } from "../server/engine/loginLimit";

let w: World, server: Server, base: string;

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

type Client = {
  get: (path: string) => Promise<Response>;
  post: (path: string, body: Record<string, string>, withToken?: boolean) => Promise<Response>;
  html: (path: string) => Promise<string>;
};

async function client(email?: string, password = DEMO_PASSWORD): Promise<Client> {
  let cookie = "",
    csrf = "";
  const get = (path: string) => fetch(base + path, { headers: { cookie }, redirect: "manual" });
  const post = (path: string, body: Record<string, string>, withToken = true) =>
    fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(withToken ? { ...body, _csrf: csrf } : body),
    });
  if (email) {
    const r = await post("/login", { email, password }, false);
    cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
    csrf = (await (await get("/")).text()).match(/name="_csrf" value="([^"]+)"/)?.[1] ?? "";
  }
  return { get, post, html: async (path) => (await get(path)).text() };
}

describe("the health check", () => {
  it("says healthy only while the database answers: with the database gone it answers 503 and logs one line with no detail", async () => {
    const up = await fetch(`${base}/healthz`);
    expect([up.status, await up.json()]).toEqual([200, { ok: true, database: true }]);

    const broken = createApp({
      ...w.db,
      q: async () => {
        throw new Error("connection to 10.1.2.3 refused for user scribe");
      },
    }).listen(0);
    const lines: string[] = [];
    const real = console.error;
    console.error = (...a: unknown[]) => {
      lines.push(a.map(String).join(" "));
    };
    try {
      const down = await fetch(`http://127.0.0.1:${(broken.address() as { port: number }).port}/healthz`);
      expect([down.status, await down.json()]).toEqual([503, { ok: false, database: false }]);
    } finally {
      console.error = real;
      await new Promise((r) => broken.close(r));
    }
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ level: "error", event: "health.failed" });
    expect(lines[0]).not.toContain("10.1.2.3");
  });
});

describe("sign-in", () => {
  it("refuses a sign-in form posted from another site, so no one can sign a browser into their own account", async () => {
    const crossSite: Array<Record<string, string>> = [{ origin: "https://elsewhere.example" }, { "sec-fetch-site": "cross-site" }];
    for (const headers of crossSite) {
      const r = await fetch(`${base}/login`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
        body: new URLSearchParams({ email: "clinician@harbor.demo", password: DEMO_PASSWORD }),
      });
      expect(r.status).toBe(403);
      expect(r.headers.get("set-cookie") ?? "").not.toContain("scribe_session");
      expect(await r.text()).toContain("Sign in from this site's own sign-in page.".replace("'", "&#39;"));
    }
    const same = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", origin: base, "sec-fetch-site": "same-origin" },
      body: new URLSearchParams({ email: "clinician@harbor.demo", password: DEMO_PASSWORD }),
    });
    expect(same.status).toBe(302);
  });

  it("sends a visitor who is not signed in to the sign-in page", async () => {
    const c = await client();
    for (const path of ["/", "/patients", "/visits/1", "/documents/1", "/audit"]) {
      const r = await c.get(path);
      expect([r.status, r.headers.get("location")], path).toEqual([302, "/login"]);
    }
  });

  it("refuses a wrong password with the same words as an unknown email, and sets no session", async () => {
    const c = await client();
    const a = await c.post("/login", { email: "clinician@harbor.demo", password: "wrong-password" }, false);
    const b = await c.post("/login", { email: "nobody@nowhere.demo", password: "wrong-password" }, false);
    expect(a.headers.get("location")).toBe(b.headers.get("location"));
    expect(decodeURIComponent(a.headers.get("location")!)).toContain("do not match");
    expect(a.headers.get("set-cookie")).toBeNull();
  });

  it("stops counting passwords after too many wrong tries", async () => {
    const c = await client();
    let last = "";
    for (let i = 0; i <= MAX_PER_PAIR; i++)
      last = decodeURIComponent(
        (await c.post("/login", { email: "staff@harbor.demo", password: "wrong-password" }, false)).headers.get("location")!,
      );
    expect(last).toContain("Too many tries");
    const right = await c.post("/login", { email: "staff@harbor.demo", password: DEMO_PASSWORD }, false);
    expect(right.headers.get("set-cookie")).toBeNull();
  });

  it("sets a session cookie that scripts cannot read", async () => {
    const r = await (await client()).post("/login", { email: "admin@harbor.demo", password: DEMO_PASSWORD }, false);
    expect(r.headers.get("set-cookie")).toMatch(/scribe_session=.*HttpOnly.*SameSite=Lax/i);
  });
});

describe("a signed-in clinician", () => {
  it("cannot post a form without the form token", async () => {
    const c = await client("clinician@harbor.demo");
    const r = await c.post("/visits/1/draft", { format: "soap" }, false);
    expect(r.status).toBe(403);
    expect(await within(w, w.orgA, (q) => q("SELECT 1 FROM notes"))).toHaveLength(0);
  });

  it("works a visit from draft to signed note to approved download, with each step in the audit trail", async () => {
    const c = await client("clinician@harbor.demo");
    const vid = (await within(w, w.orgA, (q) => q("SELECT id FROM visits WHERE reason ILIKE '%knee%'")))[0].id;
    expect((await c.post(`/visits/${vid}/draft`, { format: "soap" })).status).toBe(302);
    const html = await c.html(`/visits/${vid}`);
    expect(html).toContain("from the transcript");
    expect(html).toContain("stand-in (not a model)");
    expect(html).toContain("Nothing leaves this server.");
    expect(html).toContain("The clinician reviews and signs every note.");
    const nid = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    expect((await c.post(`/notes/${nid}/documents`, { templateId: "1" })).status).toBe(409); // not signed yet
    expect((await c.post(`/notes/${nid}/sign`, {})).status).toBe(400); // no tick
    expect((await c.post(`/notes/${nid}/sign`, { yes: "1" })).status).toBe(302);
    const tid = (await within(w, w.orgA, (q) => q("SELECT id FROM form_templates WHERE kind = 'referral_letter'")))[0].id;
    const made = await c.post(`/notes/${nid}/documents`, { templateId: String(tid) });
    const did = Number(made.headers.get("location")!.match(/documents\/(\d+)/)![1]);
    expect((await c.get(`/documents/${did}/download`)).status).toBe(409); // not approved yet
    expect((await c.post(`/documents/${did}/approve`, { yes: "1" })).status).toBe(302);
    const file = await c.get(`/documents/${did}/download`);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-disposition")).toMatch(/attachment; filename="referral-letter-\d+\.docx"/);
    const actions = (await within(w, w.orgA, (q) => q("SELECT action FROM audit_events ORDER BY id"))).map((r) => r.action);
    for (const a of ["sign_in", "draft_note", "view_visit", "sign_note", "create_document", "approve_document", "export_document"])
      expect(actions, a).toContain(a);
  });

  it("gets 'not found' for another organisation's visit, patient and document, whatever id is asked for", async () => {
    const other = await client("clinician@northgate.demo");
    const mine = await within(w, w.orgA, async (q) => ({
      visit: (await q("SELECT id FROM visits LIMIT 1"))[0].id,
      patient: (await q("SELECT id FROM patients LIMIT 1"))[0].id,
      note: (await q("SELECT id FROM notes LIMIT 1"))[0].id,
      doc: (await q("SELECT id FROM documents LIMIT 1"))[0].id,
    }));
    for (const path of [`/visits/${mine.visit}`, `/patients/${mine.patient}`, `/documents/${mine.doc}`, `/documents/${mine.doc}/download`])
      expect((await other.get(path)).status, path).toBe(404);
    expect((await other.post(`/notes/${mine.note}/amend`, {})).status).toBe(404);
    expect((await other.post(`/visits/${mine.visit}/draft`, { format: "soap" })).status).toBe(404);
    const list = await other.html("/");
    expect(list).toContain("Sutter (demo)");
    expect(list).not.toContain("Brook (demo)");
  });

  it("is not an admin: no audit trail, no people, no templates", async () => {
    const c = await client("clinician@harbor.demo");
    for (const path of ["/audit", "/team", "/templates"]) expect((await c.get(path)).status, path).toBe(403);
    expect(
      (await c.post("/team", { name: "Made Up", email: "made@up.demo", role: "admin", password: "long-enough-password" })).status,
    ).toBe(403);
  });
});

describe("an admin", () => {
  it("reads the audit trail of their own organisation only, and adds a person who can then sign in", async () => {
    const a = await client("admin@harbor.demo");
    const trail = await a.html("/audit");
    expect(trail).toContain("sign note");
    expect(trail).toContain("Dr. Robin Vale");
    expect(trail).not.toContain("Dr. Alex Imani");
    expect((await a.post("/team", { name: "Made Up Nurse", email: "nurse@harbor.demo", role: "staff", password: "short" })).status).toBe(
      400,
    );
    expect(
      (await a.post("/team", { name: "Made Up Nurse", email: "nurse@harbor.demo", role: "staff", password: "a-long-made-up-password" }))
        .status,
    ).toBe(302);
    expect(
      (await a.post("/team", { name: "Again", email: "nurse@harbor.demo", role: "staff", password: "a-long-made-up-password" })).status,
    ).toBe(400);
    const nurse = await client("nurse@harbor.demo", "a-long-made-up-password");
    expect((await nurse.get("/")).status).toBe(200);
    const uid = (await within(w, w.orgA, (q) => q("SELECT id FROM users WHERE email = 'nurse@harbor.demo'")))[0].id;
    expect((await a.post(`/team/${uid}/remove`, {})).status).toBe(302);
    expect((await nurse.get("/")).status).toBe(302); // removed: the session stops working at once
  });

  it("the audit trail cannot be rewritten: no update, no delete, even from inside the organisation", async () => {
    await expect(within(w, w.orgA, (q) => q("UPDATE audit_events SET detail = 'changed'"))).rejects.toThrow(/permission denied/i);
    await expect(within(w, w.orgA, (q) => q("DELETE FROM audit_events"))).rejects.toThrow(/permission denied/i);
  });
});
