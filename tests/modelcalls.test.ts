/** When a model fails, declines or is over its ceiling: what is retried, what is said, and what is logged. Never the content. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { visitId, world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { DEMO_VISITS } from "../server/demo/visits";
import { setModel } from "../server/model";
import { env, startupProblems } from "../server/env";
import { llmModel, noteUsage, openAiCompatibleModel } from "../server/model/llm";
import { costOf, latestCalls } from "../server/modelCalls";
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

  it("that never answers is given up on after the time allowed, said plainly, not sent again, and logged as timed out", async () => {
    let asked = 0;
    const silent = createServer(() => {
      asked++; // takes the request and never answers
    }).listen(0);
    setModel(openAiCompatibleModel(`http://127.0.0.1:${(silent.address() as { port: number }).port}/v1`, "", "made-up-model", 1));
    const before = (await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id;
    const started = Date.now();
    const r = await draft();
    const waited = Date.now() - started;
    silent.closeAllConnections();
    silent.close();
    expect(r.status).toBe(504);
    expect(await r.text()).toContain("The model did not answer within 1 seconds. Nothing was drafted.");
    expect(waited).toBeGreaterThanOrEqual(900);
    expect(waited).toBeLessThan(5000);
    expect(asked).toBe(1);
    expect((await within(w, w.orgA, (q) => q("SELECT id FROM notes WHERE visit_id = $1", [vid])))[0].id).toBe(before);
    expect((await calls()).at(-1)).toMatchObject({ ok: false, failure: "timed_out", tries: 1, output_chars: null });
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
    // The only columns that hold words are a checked choice, the model's name and a checked choice. Everything
    // else is a number, a yes or no, or a time. A new column that could hold free text or a file fails this.
    expect(cols.filter((c) => !/:(integer|boolean|numeric|timestamp with time zone)$/.test(c)).sort()).toEqual([
      "failure:text",
      "model:text",
      "purpose:text",
    ]);
    const checked = (
      await w.db.q("SELECT conname FROM pg_constraint WHERE conrelid = 'model_calls'::regclass AND contype = 'c' ORDER BY conname")
    ).map((r) => r.conname);
    expect(checked).toEqual(expect.arrayContaining(["model_calls_failure_check", "model_calls_purpose_check"]));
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
    expect((await post("/model-use/limit", { limit: "6" })).status).toBe(403); // a clinician
    const used = (await calls()).length; // 5 so far
    expect(used).toBe(5);
    await signIn("admin@harbor.demo");
    expect((await post("/model-use/limit", { limit: "minus one" })).status).toBe(400);
    expect((await post("/model-use/limit", { limit: "6" })).status).toBe(302);
    const page = await (await fetch(`${base}/model-use`, { headers: { cookie } })).text();
    expect(page).toContain("<b>5</b> model calls this month of a limit of <b>6</b>");
    expect(page).toContain("5 of this month&#39;s 6 model calls are used.");
    expect(page).toContain("declined by the model");
    expect(page).toContain("did not answer in time");
    await signIn("clinician@harbor.demo");
    expect((await draft()).status).toBe(302); // the sixth
    const sent = scripted(good);
    const over = await draft();
    expect(over.status).toBe(429);
    expect(await over.text()).toContain("This organisation has used all 6 of its model calls for this month");
    expect(sent()).toBe(0);
    expect(await calls()).toHaveLength(6);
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

describe("what a model call cost (J2)", () => {
  const prices = { priceInPerMillion: 4, priceOutPerMillion: 20 };
  it("is tokens times the operator's prices; unknown when either is missing; nothing for the stand-in", () => {
    expect(costOf({}, { inputTokens: 1_000_000, outputTokens: 0 }, prices)).toBe(4);
    expect(costOf({}, { inputTokens: 1500, outputTokens: 400 }, prices)).toBe(0.014);
    expect(costOf({}, { inputTokens: null, outputTokens: null }, prices)).toBeNull(); // the provider did not report tokens
    expect(costOf({}, { inputTokens: 1500, outputTokens: 400 }, { priceInPerMillion: null, priceOutPerMillion: 20 })).toBeNull(); // no price set
    expect(costOf({ free: true }, { inputTokens: null, outputTokens: null }, { priceInPerMillion: null, priceOutPerMillion: null })).toBe(
      0,
    );
  });

  it("a real provider's reported tokens are recorded and priced, adding up across a retry; the stand-in's call is recorded as costing nothing", async () => {
    await signIn("clinician@harbor.demo");
    await w.db.q("UPDATE orgs SET monthly_model_call_limit = NULL");
    const before = { ...env.model };
    env.model.priceInPerMillion = 4;
    env.model.priceOutPerMillion = 20;
    let n = 0;
    setModel(
      llmModel("scripted", true, async (_s, _u, schema) => {
        noteUsage(1000, n === 0 ? 50 : 200); // what the provider says each request used
        if (n++ === 0) throw new ModelUnreadable();
        return schema.parse(good);
      }),
    );
    expect((await draft()).status).toBe(302);
    let row = (
      await within(w, w.orgA, (q) => q("SELECT input_tokens, output_tokens, cost_usd, tries FROM model_calls ORDER BY id DESC LIMIT 1"))
    )[0];
    expect([row.input_tokens, row.output_tokens, row.tries, Number(row.cost_usd)]).toEqual([2000, 250, 2, 0.013]);

    // A provider that reports tokens for one request of the call and not for the other: the total is not known, so
    // neither the tokens nor the cost are stored as if they were.
    n = 0;
    setModel(
      llmModel("partly", true, async (_s, _u, schema) => {
        if (n++ === 0) {
          noteUsage(1000, 50);
          throw new ModelUnreadable();
        }
        noteUsage(undefined, undefined);
        return schema.parse(good);
      }),
    );
    expect((await draft()).status).toBe(302);
    row = (
      await within(w, w.orgA, (q) => q("SELECT input_tokens, output_tokens, cost_usd, tries FROM model_calls ORDER BY id DESC LIMIT 1"))
    )[0];
    expect(row).toEqual({ input_tokens: null, output_tokens: null, cost_usd: null, tries: 2 });

    // A provider that reports no tokens: the cost is unknown, and unknown is what is stored.
    setModel(llmModel("silent", true, async (_s, _u, schema) => schema.parse(good)));
    expect((await draft()).status).toBe(302);
    row = (await within(w, w.orgA, (q) => q("SELECT input_tokens, output_tokens, cost_usd FROM model_calls ORDER BY id DESC LIMIT 1")))[0];
    expect(row).toEqual({ input_tokens: null, output_tokens: null, cost_usd: null });

    setModel(standinModel());
    await within(w, w.orgA, (q) => q("UPDATE visits SET transcript = $1 WHERE id = $2", [DEMO_VISITS.soreThroat.transcript, vid]));
    expect((await draft()).status).toBe(302);
    row = (await within(w, w.orgA, (q) => q("SELECT input_tokens, cost_usd FROM model_calls ORDER BY id DESC LIMIT 1")))[0];
    expect([row.input_tokens, Number(row.cost_usd)]).toEqual([null, 0]);
    Object.assign(env.model, before);
  });

  it("the operator's command prints the latest calls with size, time and cost, across organisations, and no content", async () => {
    const rows = await latestCalls(w.db, 3);
    expect(rows).toHaveLength(3);
    expect(rows[0].id).toBeGreaterThan(rows[1].id);
    expect(Object.keys(rows[0]).sort()).toEqual(
      [
        "at",
        "cost_usd",
        "failure",
        "id",
        "input_chars",
        "input_tokens",
        "model",
        "ms",
        "ok",
        "org",
        "output_chars",
        "output_tokens",
        "purpose",
        "tries",
      ].sort(),
    );
    expect(rows[0].org).toBe("Harbor Street Family Clinic (demo)");
    expect(typeof rows[0].ms).toBe("number");
    expect(JSON.stringify(rows).toLowerCase()).not.toContain("sore throat");
  });

  it("a price that is not a number stops the server from starting", () => {
    const bad = startupProblems({
      ...env,
      demoMode: true,
      model: { ...env.model, provider: "standin", priceInPerMillion: Number("four dollars"), priceOutPerMillion: -1 },
    });
    expect(bad).toEqual([
      "MODEL_PRICE_IN_PER_MTOK is not a price. Give a number of US dollars per million tokens, or leave it empty.",
      "MODEL_PRICE_OUT_PER_MTOK is not a price. Give a number of US dollars per million tokens, or leave it empty.",
    ]);
  });
});
