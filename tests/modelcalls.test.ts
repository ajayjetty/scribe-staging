/** When a model fails, declines or is over its ceiling: what is retried, what is said, and what is logged. Never the content. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { DEMO_VISITS } from "../server/demo/visits";
import { setModel } from "../server/model";
import { llmModel } from "../server/model/llm";
import { standinModel } from "../server/model/standin";
import { ModelDeclined, ModelUnreadable, type Draft } from "../server/model/types";

let w: World,
  server: Server,
  base: string,
  cookie = "",
  csrf = "",
  vid: number;
const good: Draft = {
  items: [{ section: "subjective", text: "Sore throat for three days.", quote: "My throat has been sore for about three days" }],
  medications: [],
  vitals: [],
  problems: [],
  planItems: [],
};

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  vid = await visitId(w, w.orgA, "Sore throat");
});
afterAll(async () => {
  setModel(undefined);
  await new Promise((r) => server.close(r));
  await w.db.close();
});

async function signIn(email: string): Promise<void> {
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
  });
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
}
const post = (path: string, body: Record<string, string>) =>
  fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...body, _csrf: csrf }),
  });
const draft = () => post(`/visits/${vid}/draft`, { format: "soap" });
const calls = () =>
  within(w, w.orgA, (q) =>
    q("SELECT purpose, model, left_server, input_chars, output_chars, ok, failure, tries FROM model_calls ORDER BY id"),
  );
/** A model whose answers are scripted, one per call. */
function scripted(...answers: Array<Draft | Error>) {
  let n = 0;
  setModel(
    llmModel("scripted", true, async (_s, _u, schema) => {
      const a = answers[Math.min(n++, answers.length - 1)];
      if (a instanceof Error) throw a;
      return schema.parse(a);
    }),
  );
  return () => n;
}

describe("a model call", () => {
  it("that comes back unreadable is tried once more, and the second answer is used", async () => {
    await signIn("clinician@harbor.demo");
    const sent = scripted(new ModelUnreadable(), good);
    const r = await draft();
    expect(r.status).toBe(302);
    expect(sent()).toBe(2);
    expect((await calls()).at(-1)).toMatchObject({
      purpose: "draft",
      model: "scripted",
      left_server: true,
      ok: true,
      failure: null,
      tries: 2,
      input_chars: DEMO_VISITS.soreThroat.transcript.length,
    });
  });

  it("that is unreadable twice says so plainly, saves nothing new, and is logged as unreadable", async () => {
    const before = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    const sent = scripted(new ModelUnreadable(), new ModelUnreadable());
    const r = await draft();
    expect(r.status).toBe(502);
    expect(await r.text()).toContain("cut off or could not be read. Nothing was drafted. Try again.");
    expect(sent()).toBe(2);
    expect((await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id).toBe(before); // the earlier draft is untouched
    expect((await calls()).at(-1)).toMatchObject({ ok: false, failure: "unreadable", tries: 2, output_chars: null });
  });

  it("that the model declines is never sent again, and is logged as declined", async () => {
    const sent = scripted(new ModelDeclined());
    const r = await draft();
    expect(r.status).toBe(502);
    expect(await r.text()).toContain("The model declined this request. Nothing was drafted.");
    expect(sent()).toBe(1);
    expect((await calls()).at(-1)).toMatchObject({ ok: false, failure: "declined", tries: 1 });
  });

  it("that fails for any other reason shows no internals and is logged as other", async () => {
    scripted(new Error("ECONNRESET at internal/secret/path with key abc"));
    const r = await draft();
    expect(r.status).toBe(500);
    const html = await r.text();
    expect(html).toContain("Something went wrong. Nothing was saved.");
    expect(html).not.toContain("ECONNRESET");
    expect((await calls()).at(-1)).toMatchObject({ ok: false, failure: "other" });
  });

  it("is logged without any content: the table has no column that could hold a transcript or an answer", async () => {
    const cols = (
      await w.db.q(
        "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'model_calls' ORDER BY ordinal_position",
      )
    ).map((c) => `${c.column_name}:${c.data_type}`);
    expect(cols).toEqual([
      "id:integer",
      "org_id:integer",
      "user_id:integer",
      "purpose:text",
      "model:text",
      "left_server:boolean",
      "input_chars:integer",
      "output_chars:integer",
      "ok:boolean",
      "failure:text",
      "tries:integer",
      "ms:integer",
      "at:timestamp with time zone",
    ]);
    const everything = JSON.stringify(await within(w, w.orgA, (q) => q("SELECT * FROM model_calls")));
    for (const words of ["sore", "throat", "ibuprofen", "Jordan", "Avery"])
      expect(everything.toLowerCase()).not.toContain(words.toLowerCase());
    await expect(within(w, w.orgA, (q) => q("UPDATE model_calls SET ok = true"))).rejects.toThrow(/permission denied/i);
    expect(await within(w, w.orgB, (q) => q("SELECT 1 FROM model_calls"))).toHaveLength(0);
  });
});

describe("the monthly ceiling", () => {
  it("only an admin sets it; a warning shows from four fifths; at the ceiling drafting is refused and nothing is sent", async () => {
    setModel(standinModel());
    expect((await post("/model-use/limit", { limit: "5" })).status).toBe(403); // a clinician
    const used = (await calls()).length; // 4 so far
    expect(used).toBe(4);
    await signIn("admin@harbor.demo");
    expect((await post("/model-use/limit", { limit: "minus one" })).status).toBe(400);
    expect((await post("/model-use/limit", { limit: "5" })).status).toBe(302);
    const page = await (await fetch(`${base}/model-use`, { headers: { cookie } })).text();
    expect(page).toContain("<b>4</b> model calls this month of a limit of <b>5</b>");
    expect(page).toContain("4 of this month&#39;s 5 model calls are used.");
    expect(page).toContain("declined by the model");
    await signIn("clinician@harbor.demo");
    expect((await draft()).status).toBe(302); // the fifth
    const sent = scripted(good);
    const over = await draft();
    expect(over.status).toBe(429);
    expect(await over.text()).toContain("has used all 5 of its model calls for this month");
    expect(sent()).toBe(0);
    expect(await calls()).toHaveLength(5);
    // The other organisation has its own count.
    await signIn("clinician@northgate.demo");
    setModel(standinModel());
    const theirs = (await within(w, w.orgB, (q) => q("SELECT id FROM visits LIMIT 1")))[0].id;
    expect((await post(`/visits/${theirs}/draft`, { format: "progress" })).status).toBe(302);
    await signIn("admin@harbor.demo");
    expect((await post("/model-use/limit", { limit: "" })).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT monthly_model_call_limit AS l FROM orgs")))[0].l).toBeNull();
  });
});
