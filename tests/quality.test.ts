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
import { exportNote, getNote, getVisit, signNote, storeDraft, type User } from "../server/notes";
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
      expect(await r.text()).not.toContain("Jordan Avery");
    } finally {
      console.error = real;
      setModel(standinModel());
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[error\] POST \/visits\/:id\/draft Error/);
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
    const throat = await visitId(w, w.orgA, "Diabetes"),
      knee = await visitId(w, w.orgA, "knee");
    await w.db.q(
      "UPDATE visits SET transcript = 'Clinician: a made-up line about a sore ankle that is long enough.' WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM notes WHERE visit_id = $1 AND status <> 'draft')",
      [throat],
    );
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
    expect(startupProblems({ ...real, model: { provider: "anthropic", apiKey: "", name: "", baseUrl: "" } })).toEqual([
      "MODEL_PROVIDER is anthropic but MODEL_API_KEY is empty.",
    ]);
    expect(startupProblems({ ...real, model: { provider: "openai-compatible", apiKey: "", name: "m", baseUrl: "" } })[0]).toContain(
      "MODEL_BASE_URL or MODEL_NAME is empty",
    );
    expect(
      startupProblems({ ...real, transcribe: { provider: "openai-compatible", apiKey: "", model: "", baseUrl: "http://x" } })[0],
    ).toContain("TRANSCRIBE_BASE_URL or TRANSCRIBE_MODEL is empty");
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
