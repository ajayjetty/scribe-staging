/** Roadmap item 17 through the browser's door: make a meeting, draft it, accept a record update and a task, close the task. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { world, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_MEETINGS } from "../server/demo/meetings";
import { DEMO_PASSWORD } from "../server/demo/seed";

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

async function signedIn(email: string) {
  let cookie = "";
  const get = (path: string) => fetch(base + path, { headers: { cookie }, redirect: "manual" });
  const r = await fetch(base + "/login", {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
  });
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  const csrf = (await (await get("/")).text()).match(/name="_csrf" value="([^"]+)"/)?.[1] ?? "";
  const post = (path: string, body: [string, string][]) =>
    fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams([...body, ["_csrf", csrf]]),
    });
  return { get, post, html: async (p: string) => (await get(p)).text() };
}

describe("meetings in the app", () => {
  it("goes from notes to proposals to a changed record and a closed task, each by a person's hand", async () => {
    const staff = await signedIn("staff@harbor.demo");
    const ids = await w.db.q("SELECT id FROM patients WHERE record_number IN ('HS-0001', 'HS-0002') ORDER BY record_number");
    const made = await staff.post("/meetings", [
      ["title", "Morning huddle (demo)"],
      ["kind", "huddle"],
      ["heldOn", "2026-12-04"],
      ["transcript", DEMO_MEETINGS.huddle.transcript],
      ["patientIds", String(ids[0].id)],
      ["patientIds", String(ids[1].id)],
    ]);
    expect(made.status).toBe(302);
    const at = made.headers.get("location")!.split("?")[0];
    expect(await staff.html(at)).toContain("Draft tasks, follow-ups and record updates");

    expect((await staff.post(`${at}/draft`, [])).status).toBe(302);
    const page = await staff.html(at);
    expect(page).toContain("Record updates (3)");
    expect(page).toContain("555-0199");
    expect(page).toContain("<mark");

    const phone = (await w.db.q("SELECT id FROM meeting_items WHERE field = 'phone'"))[0].id;
    expect((await staff.post(`/meeting-items/${phone}/accept`, [["patientId", String(ids[0].id)]])).status).toBe(400);
    expect(
      (
        await staff.post(`/meeting-items/${phone}/accept`, [
          ["patientId", String(ids[0].id)],
          ["yes", "1"],
        ])
      ).status,
    ).toBe(302);
    expect((await w.db.q("SELECT phone FROM patients WHERE id = $1", [ids[0].id]))[0].phone).toBe("555-0199");

    const fax = (await w.db.q("SELECT id FROM meeting_items WHERE text LIKE '%fax%'"))[0].id;
    await staff.post(`/meeting-items/${fax}/accept`, [
      ["text", "Put paper in the fax machine"],
      ["assigneeId", ""],
      ["dueOn", "2026-12-05"],
      ["patientId", ""],
      ["yes", "1"],
    ]);
    const tasks = await staff.html("/tasks");
    expect(tasks).toContain("Put paper in the fax machine");
    expect(tasks).toContain("2026-12-05");
    const task = (await w.db.q("SELECT id FROM tasks"))[0].id;
    expect((await staff.post(`/tasks/${task}/done`, [])).status).toBe(302);
    expect(await staff.html("/tasks")).toContain("No open tasks.");

    const admin = await signedIn("admin@harbor.demo");
    expect((await admin.get("/meetings")).status).toBe(403);
  });
});
