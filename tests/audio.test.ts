/** A recording becomes a transcript, and from there follows the same flow as a typed visit. No key, no real voice. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { env } from "../server/env";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { demoRecording, DEMO_RECORDING_KEYS } from "../server/demo/recordings";
import { DEMO_VISITS } from "../server/demo/visits";
import { getModel } from "../server/model";
import { storeDraft } from "../server/notes";
import { getVisit } from "../server/visits";
import { isAudio, openAiCompatibleTranscriber, setTranscriber, standinTranscriber } from "../server/transcribe";

let w: World,
  app: Server,
  base: string,
  fake: Server,
  fakeUrl: string,
  cookie = "",
  csrf = "";
const seen: Array<{ auth?: string; type?: string; bytes: number }> = [];
let fakeAnswer: { status: number; body: string } = {
  status: 200,
  body: JSON.stringify({ text: "Clinician: made up words from the fake server." }),
};

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  setTranscriber(standinTranscriber());
  app = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(app.address() as { port: number }).port}`;
  fake = createServer((req, res) => {
    let n = 0;
    req.on("data", (c: Buffer) => {
      n += c.length;
    });
    req.on("end", () => {
      seen.push({ auth: req.headers.authorization, type: req.headers["content-type"], bytes: n });
      res.writeHead(fakeAnswer.status, { "content-type": "application/json" }).end(fakeAnswer.body);
    });
  }).listen(0);
  fakeUrl = `http://127.0.0.1:${(fake.address() as { port: number }).port}/v1`;
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: "clinician@harbor.demo", password: DEMO_PASSWORD }),
  });
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  csrf = (await (await fetch(`${base}/`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
});
afterAll(async () => {
  setTranscriber(undefined);
  env.keepRecordings = false;
  await new Promise((r) => app.close(r));
  await new Promise((r) => fake.close(r));
  await w.db.close();
});

async function upload(bytes: Buffer, name: string, type: string): Promise<Response> {
  const p = (
    await within(w, w.orgA, (q) => q("SELECT p.id AS pid, u.id AS uid FROM patients p, users u WHERE u.role = 'clinician' LIMIT 1"))
  )[0];
  const form = new FormData();
  for (const [k, v] of Object.entries({
    _csrf: csrf,
    patientId: String(p.pid),
    clinicianId: String(p.uid),
    visitDate: "2026-12-01",
    visitType: "office",
    transcript: "",
  }))
    form.append(k, v);
  form.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
  return fetch(`${base}/visits`, { method: "POST", redirect: "manual", headers: { cookie }, body: form });
}

describe("the stand-in transcriber", () => {
  it("hands back each demo visit's made-up transcript for its demo recording, and the recordings are tones, not speech", async () => {
    const t = standinTranscriber();
    expect(t.leavesServer).toBe(false);
    expect(t.name).toContain("not speech recognition");
    for (const k of DEMO_RECORDING_KEYS) {
      const wav = demoRecording(k);
      expect(wav.subarray(0, 4).toString()).toBe("RIFF");
      expect(wav.length).toBe(16044);
      expect((await t.transcribe(wav, `${k}.wav`)).text).toBe(DEMO_VISITS[k].transcript);
    }
  });
  it("refuses any other audio in plain words and never invents a transcript", async () => {
    await expect(standinTranscriber().transcribe(Buffer.from("not a demo recording"), "x.wav")).rejects.toThrow(/cannot hear/);
  });
  it("knows a recording from a transcript file by its name or type", () => {
    for (const [n, m] of [
      ["a.wav", ""],
      ["a.MP3", ""],
      ["a.m4a", ""],
      ["a.webm", ""],
      ["a.bin", "audio/ogg"],
    ])
      expect(isAudio(n, m), n).toBe(true);
    for (const n of ["a.txt", "a.docx", "a.pdf", "a.vtt"]) expect(isAudio(n, "text/plain"), n).toBe(false);
  });
});

describe("a transcription server with the OpenAI audio API", () => {
  it("is sent the recording with the key, and its text comes back", async () => {
    const t = openAiCompatibleTranscriber(fakeUrl, "made-up-key", "made-up-model", 30);
    expect(t.leavesServer).toBe(false); // this machine
    expect(openAiCompatibleTranscriber("https://api.example.com/v1", "", "m", 30).leavesServer).toBe(true);
    expect((await t.transcribe(demoRecording("kneePain"), "visit.wav", "audio/wav")).text).toBe(
      "Clinician: made up words from the fake server.",
    );
    const last = seen.at(-1)!;
    expect(last.auth).toBe("Bearer made-up-key");
    expect(last.type).toContain("multipart/form-data");
    expect(last.bytes).toBeGreaterThan(16044);
  });
  it("says plainly when the server fails, answers empty, or cannot be reached", async () => {
    const t = openAiCompatibleTranscriber(fakeUrl, "", "m", 30);
    fakeAnswer = { status: 500, body: "{}" };
    await expect(t.transcribe(Buffer.from("x"), "a.wav")).rejects.toThrow("The transcription server answered 500");
    fakeAnswer = { status: 200, body: JSON.stringify({ text: "  " }) };
    await expect(t.transcribe(Buffer.from("x"), "a.wav")).rejects.toThrow("The transcription came back empty. Nothing was saved.");
    await expect(openAiCompatibleTranscriber("http://127.0.0.1:1/v1", "", "m", 30).transcribe(Buffer.from("x"), "a.wav")).rejects.toThrow(
      "The transcription server could not be reached. Nothing was saved.",
    );
    expect(() => openAiCompatibleTranscriber("", "", "", 30)).toThrow(/TRANSCRIBE_BASE_URL/);
  });
  it("gives up on a server that never answers after the time allowed, and says so", async () => {
    const silent = createServer(() => {
      // takes the recording and never answers
    }).listen(0);
    const t = openAiCompatibleTranscriber(`http://127.0.0.1:${(silent.address() as { port: number }).port}/v1`, "", "m", 1);
    const started = Date.now();
    await expect(t.transcribe(Buffer.from("x"), "a.wav")).rejects.toThrow(
      "The transcription server did not answer within 1 seconds. Nothing was saved.",
    );
    expect(Date.now() - started).toBeLessThan(5000);
    silent.closeAllConnections();
    silent.close();
  });
});

describe("uploading a recording", () => {
  it("makes a visit whose transcript came from audio, drops the recording, and the note then traces like any other", async () => {
    const r = await upload(demoRecording("kneePain"), "knee.wav", "audio/wav");
    expect(r.status).toBe(302);
    expect(decodeURIComponent(r.headers.get("location")!)).toContain("Recording transcribed");
    const vid = Number(r.headers.get("location")!.match(/visits\/(\d+)/)![1]);
    const v = (
      await within(w, w.orgA, (q) => q("SELECT transcript, transcript_source, transcribed_by FROM visits WHERE id = $1", [vid]))
    )[0];
    expect(v).toEqual({
      transcript: DEMO_VISITS.kneePain.transcript,
      transcript_source: "audio",
      transcribed_by: "stand-in (not speech recognition)",
    });
    expect(await within(w, w.orgA, (q) => q("SELECT 1 FROM recordings"))).toHaveLength(0);
    const audit = (
      await within(w, w.orgA, (q) => q("SELECT detail FROM audit_events WHERE action = 'create_visit' AND subject_id = $1", [vid]))
    )[0];
    expect(audit.detail).toBe("transcript audio, transcribed by stand-in (not speech recognition), recording not kept");
    const who = await w.user(w.orgA, "clinician");
    const visit = await within(w, w.orgA, (q) => getVisit(q, vid));
    const draft = await getModel().draft(visit.transcript, "soap");
    expect(await within(w, w.orgA, (q) => storeDraft(q, who, visit, "soap", draft, "test"))).toMatchObject({ untraced: 0, leftOut: 0 });
  });

  it("keeps the recording beside the visit only when the server is set to keep recordings, and only its own organisation can read it", async () => {
    env.keepRecordings = true;
    const r = await upload(demoRecording("soreThroat"), "throat.wav", "audio/wav");
    env.keepRecordings = false;
    const vid = Number(r.headers.get("location")!.match(/visits\/(\d+)/)![1]);
    const rec = await within(w, w.orgA, (q) => q("SELECT visit_id, file_name, octet_length(bytes) AS n FROM recordings"));
    expect(rec).toEqual([{ visit_id: vid, file_name: "throat.wav", n: 16044 }]);
    expect(await within(w, w.orgB, (q) => q("SELECT 1 FROM recordings"))).toHaveLength(0);
  });

  it("saves nothing when the recording cannot be transcribed", async () => {
    const before = (await within(w, w.orgA, (q) => q("SELECT count(*)::int AS n FROM visits")))[0].n;
    const r = await upload(Buffer.from("some other audio"), "other.mp3", "audio/mpeg");
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("The stand-in transcriber cannot hear.");
    expect((await within(w, w.orgA, (q) => q("SELECT count(*)::int AS n FROM visits")))[0].n).toBe(before);
  });

  it("the page names the transcriber and says recordings stay on this server; demo recordings download in demo mode only", async () => {
    const html = await (await fetch(`${base}/visits/new`, { headers: { cookie } })).text();
    expect(html).toContain("Transcribing recordings with: <b>stand-in (not speech recognition)</b>. Recordings stay on this server.");
    expect(html).toContain("The recording is not kept once its transcript is saved.");
    expect((await fetch(`${base}/demo/recordings/kneePain.wav`, { headers: { cookie } })).status).toBe(404);
    env.demoMode = true;
    const f = await fetch(`${base}/demo/recordings/kneePain.wav`, { headers: { cookie } });
    env.demoMode = false;
    expect(f.headers.get("content-type")).toBe("audio/wav");
    expect(Buffer.from(await f.arrayBuffer()).equals(demoRecording("kneePain"))).toBe(true);
  });
});
