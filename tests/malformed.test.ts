/**
 * B4: EVERY ROUTE REFUSES MALFORMED INPUT IN PLAIN WORDS.
 *
 * The routes are read from the running app, so a new route is covered the day it is added. Each one is sent,
 * by a clinician and by an admin: ids that are not numbers, ids of nothing, an empty form, and a form of
 * rubbish. No answer may be a server error or carry internals, and nothing may be stored by a form that
 * names a record that does not exist.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { Express } from "express";
import { world, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";

type Route = { method: "get" | "post"; path: string };
let w: World, app: Express, server: Server, base: string, routes: Route[];
const sessions: Record<string, { cookie: string; csrf: string }> = {};

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  app = createApp(w.db);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const stack = (app as unknown as { _router: { stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }> } })._router
    .stack;
  routes = stack
    .filter((l) => l.route)
    .flatMap((l) => (["get", "post"] as const).filter((m) => l.route!.methods[m]).map((method) => ({ method, path: l.route!.path })));
  for (const email of ["clinician@harbor.demo", "admin@harbor.demo"]) {
    const r = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
    });
    const cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
    const csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
    sessions[email] = { cookie, csrf };
  }
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

const RUBBISH = {
  a: "\u0000<>'\"",
  visitDate: "not a date",
  patientId: "x",
  clinicianId: "-1",
  limit: "many",
  email: "nobody",
  role: "owner",
  kind: "?",
};
const withParams = (path: string, value: string): string => path.replace(/:[A-Za-z]+/g, value);
async function send(who: string, r: Route, path: string, body: Record<string, string>): Promise<{ status: number; text: string }> {
  const s = sessions[who];
  const res = await fetch(base + path, {
    method: r.method.toUpperCase(),
    redirect: "manual",
    headers: { cookie: s.cookie, ...(r.method === "post" ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    ...(r.method === "post" ? { body: new URLSearchParams({ ...body, _csrf: s.csrf }) } : {}),
  });
  // Some forms refuse by going back to their page with the reason in the address, sealed by the server. That is a refusal, not a success.
  const refusedByRedirect = res.status === 302 && (res.headers.get("location") ?? "").includes("error=");
  return { status: refusedByRedirect ? 400 : res.status, text: await res.text() };
}
/** What a person may be shown: never a stack trace, a file path, a query or the name of an error class. */
function expectPlain(text: string, at: string): void {
  for (const leak of ["node_modules", "    at ", "TypeError", "SELECT ", "INSERT INTO", "violates", "server/routes"])
    expect(text, `${at} shows ${leak}`).not.toContain(leak);
}
const rowCounts = async (): Promise<string> =>
  JSON.stringify(
    await w.db
      .q(`SELECT (SELECT count(*) FROM notes)::int AS notes, (SELECT count(*) FROM note_items)::int AS items, (SELECT count(*) FROM documents)::int AS documents,
      (SELECT count(*) FROM document_fields)::int AS fields, (SELECT count(*) FROM patients)::int AS patients, (SELECT count(*) FROM visits)::int AS visits,
      (SELECT count(*) FROM users)::int AS users, (SELECT count(*) FROM form_templates)::int AS templates, (SELECT count(*) FROM code_suggestions)::int AS codes`),
  );

describe("every route, sent malformed input", () => {
  it("is found: the test reads the routes from the running app", () => {
    expect(routes.length).toBeGreaterThanOrEqual(60);
    expect(routes.filter((r) => r.path.includes(":")).length).toBeGreaterThanOrEqual(30);
  });

  it("with an id that is not a number, or is the number of nothing, answers 'not found' or refuses, never a server error, and stores nothing", async () => {
    const before = await rowCounts();
    const tried: string[] = [];
    for (const r of routes.filter((x) => x.path.includes(":"))) {
      for (const value of ["abc", "999999", "-1", "1.5", "1%20OR%201=1"]) {
        for (const who of Object.keys(sessions)) {
          for (const body of r.method === "post" ? [{}, RUBBISH] : [{}]) {
            const at = `${who} ${r.method.toUpperCase()} ${withParams(r.path, value)}`;
            const res = await send(who, r, withParams(r.path, value), body);
            expect([400, 403, 404, 409], `${at} answered ${res.status}`).toContain(res.status);
            expectPlain(res.text, at);
            tried.push(at);
          }
        }
      }
    }
    expect(tried.length).toBeGreaterThan(400);
    expect(await rowCounts()).toBe(before);
  });

  // A form with nothing in it is a valid choice on these: it clears a setting. The rubbish form carries none of their
  // own fields except a limit that is not a number, which must be refused.
  const EMPTY_IS_A_CHOICE = new Set(["/logout", "/settings/consent", "/settings/vocabulary", "/model-use/limit"]);

  it("with an empty form or a form of rubbish, where the route takes no id, refuses in plain words or is one of the few where empty is a choice", async () => {
    const before = await rowCounts();
    const refused: string[] = [];
    for (const r of routes.filter((x) => x.method === "post" && !x.path.includes(":") && x.path !== "/login" && x.path !== "/logout")) {
      for (const who of Object.keys(sessions)) {
        for (const body of [{}, RUBBISH]) {
          const at = `${who} POST ${r.path} ${body === RUBBISH ? "rubbish" : "empty"}`;
          const res = await send(who, r, r.path, body);
          expect(res.status, at).not.toBe(500);
          expectPlain(res.text, at);
          if (res.status === 302) expect(EMPTY_IS_A_CHOICE.has(r.path), `${at} was accepted`).toBe(true);
          else {
            expect([400, 403, 413], `${at} answered ${res.status}`).toContain(res.status);
            refused.push(at);
          }
        }
      }
    }
    expect(refused.length).toBeGreaterThan(15);
    expect(await rowCounts()).toBe(before);
  });
});
