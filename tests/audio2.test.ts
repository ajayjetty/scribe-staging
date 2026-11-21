/** Captions, times in the recording, who is speaking, the word list, the rules for keeping recordings, and one transcription at a time. */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { world, within, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { demoRecording } from "../server/demo/recordings";
import { setModel } from "../server/model";
import { draftPrompt, llmModel } from "../server/model/llm";
import { StandinCannot, standinModel } from "../server/model/standin";
import { unusedClinicianSentences } from "../server/provenance";
import { purgeRecordings } from "../server/recordings";
import { renameSpeakers, speakersOf } from "../server/speakers";
import { inTurn, openAiCompatibleTranscriber, setTranscriber, standinTranscriber, transcriptionsWaiting } from "../server/transcribe";
import { applyVocabulary, clock, marksFromSegments, readCaptions, secondsAt } from "../server/transcribe/captions";

const VTT = `WEBVTT

NOTE a made-up telehealth call

1
00:00:01.000 --> 00:00:04.000
<v Speaker 1>What brings you in today?

2
00:00:05.500 --> 00:00:09.000
<v Speaker 2>My ankle has hurt since Tuesday after a fall.

3
00:01:12.000 --> 00:01:20.000
<v Speaker 1>Your blood pressure is 118 over 76. I think this is a sprain.

4
00:02:03.250 --> 00:02:08.000
<v Speaker 1>Let us follow up in two weeks.
`;
const SRT = `1\n00:00:02,000 --> 00:00:04,000\nClinician: How are you feeling?\n\n2\n01:00:05,000 --> 01:00:09,000\nPatient: Much better, thank you for asking.\n`;

describe("caption files", () => {
  it("become a transcript with a speaker on each line and the time each line was said", () => {
    const t = readCaptions(VTT);
    expect(t.text.split("\n")).toEqual([
      "Speaker 1: What brings you in today?",
      "Speaker 2: My ankle has hurt since Tuesday after a fall.",
      "Speaker 1: Your blood pressure is 118 over 76. I think this is a sprain.",
      "Speaker 1: Let us follow up in two weeks.",
    ]);
    expect(t.marks.map((m) => m.seconds)).toEqual([1, 5, 72, 123]);
    for (const m of t.marks) expect(t.text.slice(m.at).startsWith("Speaker")).toBe(true);
    const s = readCaptions(SRT);
    expect(s.text).toBe("Clinician: How are you feeling?\nPatient: Much better, thank you for asking.");
    expect(s.marks.map((m) => m.seconds)).toEqual([2, 3605]);
    expect(() => readCaptions("WEBVTT\n\nNOTE nothing here")).toThrow(/no captions/);
  });
  it("give the time for any place in the transcript", () => {
    const t = readCaptions(VTT);
    expect(secondsAt(t.marks, t.text.indexOf("118 over 76"))).toBe(72);
    expect(secondsAt(t.marks, 0)).toBe(1);
    expect(secondsAt(null, 10)).toBeNull();
    expect([clock(72), clock(5), clock(3605)]).toEqual(["1:12", "0:05", "60:05"]);
  });
  it("a transcriber's timed segments are placed in the joined transcript, in order", () => {
    const text = "Hello there. I think this is a sprain. Hello there.";
    expect(
      marksFromSegments(text, [
        { seconds: 0, text: " Hello there." },
        { seconds: 4, text: "I think this is a sprain." },
        { seconds: 9, text: "Hello there." },
        { seconds: 12, text: "never said" },
      ]),
    ).toEqual([
      { at: 0, seconds: 0 },
      { at: 13, seconds: 4 },
      { at: 39, seconds: 9 },
    ]);
  });
});

describe("who is speaking", () => {
  const t = readCaptions(VTT);
  it("lists the speakers, and renaming them changes only the labels and moves the times with them", () => {
    expect(speakersOf(t.text)).toEqual([
      { label: "Speaker 1", lines: 3 },
      { label: "Speaker 2", lines: 1 },
    ]);
    const r = renameSpeakers(t.text, { "Speaker 1": "Clinician", "Speaker 2": "Patient", Nobody: "x" });
    expect(r.lines).toBe(4);
    expect(r.text.split("\n")[1]).toBe("Patient: My ankle has hurt since Tuesday after a fall.");
    expect(r.text.replace(/^(Clinician|Patient): /gm, "")).toBe(t.text.replace(/^Speaker \d: /gm, ""));
    const moved = r.moved(t.marks);
    expect(moved.map((m) => m.seconds)).toEqual([1, 5, 72, 123]);
    for (const m of moved) expect(/^(Clinician|Patient): /.test(r.text.slice(m.at))).toBe(true);
    expect(renameSpeakers(t.text, { "Speaker 1": "Speaker 1", "Speaker 2": "  " }).lines).toBe(0);
  });
  it("naming speakers never decides who the clinician is: that is a separate stored choice", () => {
    const named = renameSpeakers(t.text, { "Speaker 1": "Clinician", "Speaker 2": "Patient" }).text;
    expect(unusedClinicianSentences(named, [], null)).toEqual([]); // a label that reads "Clinician" is still only a label
    expect(unusedClinicianSentences(named, [], "Clinician").map((l) => l.text)).toEqual([
      "Your blood pressure is 118 over 76.",
      "I think this is a sprain.",
      "Let us follow up in two weeks.",
    ]);
    expect(unusedClinicianSentences(t.text, [], "Speaker 1")).toHaveLength(3); // works just as well before renaming
  });
});

describe("dictation: the clinician speaks the note", () => {
  const said =
    "Subjective. Patient reports three days of ankle pain after a fall. No numbness. Objective. Swelling over the outer ankle. Blood pressure 118 over 76. Assessment. Ankle sprain. Plan. Rest and ice. Follow up in two weeks.";
  it("needs a model: the stand-in has nothing recorded for a dictation and refuses, in either mode", async () => {
    await expect(standinModel().draft(said, "soap")).rejects.toThrow(StandinCannot);
    await expect(standinModel().draft(said, "soap", { style: "bullets", length: "standard", dictation: true })).rejects.toThrow(
      StandinCannot,
    );
  });
  it("tells a real model the speaker is the author and that spoken headings are not lines", () => {
    const p = draftPrompt(said, "soap", { style: "bullets", length: "standard", dictation: true });
    expect(p.user).toContain("is the clinician dictating their own SOAP note");
    expect(p.user).toContain("They are the author.");
    expect(draftPrompt(said, "soap").user).toContain("Draft a SOAP note from the visit transcript below.");
    expect(p.system).toContain('Every item carries "quote"');
  });
});

describe("the organisation's word list", () => {
  it("writes a listed word exactly as listed wherever it appears in another letter case, whole words only", () => {
    const r = applyVocabulary(
      "Patient takes lisinopril and METFORMIN. dr. vale said the metformins are fine. Harbor street clinic.",
      "Lisinopril\nmetformin\nDr. Vale\nHarbor Street",
    );
    expect(r.text).toBe("Patient takes Lisinopril and metformin. Dr. Vale said the metformins are fine. Harbor Street clinic.");
    expect(r.changed).toBe(4);
    expect(applyVocabulary("nothing listed here", "")).toEqual({ text: "nothing listed here", changed: 0 });
    expect(applyVocabulary("a (b) c", "(b)\n.*").text).toBe("a (b) c"); // a listed word is never read as a pattern
  });
});

describe("one transcription at a time", () => {
  it("a second recording waits until the first is done, and a failure does not block the next", async () => {
    const order: string[] = [];
    let release!: () => void;
    const first = inTurn(async () => {
      order.push("first starts");
      await new Promise<void>((r) => {
        release = r;
      });
      order.push("first ends");
      return 1;
    });
    const second = inTurn(async () => {
      order.push("second starts");
      throw new Error("made-up failure");
    });
    const third = inTurn(async () => {
      order.push("third starts");
      return 3;
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(order).toEqual(["first starts"]);
    expect(transcriptionsWaiting()).toBe(3);
    release();
    expect(await first).toBe(1);
    await expect(second).rejects.toThrow("made-up failure");
    expect(await third).toBe(3);
    expect(order).toEqual(["first starts", "first ends", "second starts", "third starts"]);
    expect(transcriptionsWaiting()).toBe(0);
  });
});

describe("in the app", () => {
  let w: World,
    app: Server,
    base: string,
    fake: Server,
    cookie = "",
    csrf = "",
    adminCookie = "",
    adminCsrf = "";
  const sent: string[] = [];
  beforeAll(async () => {
    w = await world();
    await loadSecret(w.db);
    app = createApp(w.db).listen(0);
    base = `http://127.0.0.1:${(app.address() as { port: number }).port}`;
    fake = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        sent.push(Buffer.concat(chunks).toString("latin1"));
        res.writeHead(200, { "content-type": "application/json" }).end(
          JSON.stringify({
            text: "Speaker 1: The patient takes lisinopril every day.\nSpeaker 2: Yes, every morning with water.",
            segments: [
              { start: 0.4, text: "Speaker 1: The patient takes lisinopril every day." },
              { start: 6.2, text: "Speaker 2: Yes, every morning with water." },
            ],
          }),
        );
      });
    }).listen(0);
    const sign = async (email: string) => {
      const r = await fetch(`${base}/login`, {
        method: "POST",
        redirect: "manual",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ email, password: DEMO_PASSWORD }),
      });
      const c = (r.headers.get("set-cookie") ?? "").split(";")[0];
      return [c, (await (await fetch(`${base}/account`, { headers: { cookie: c } })).text()).match(/name="_csrf" value="([^"]+)"/)![1]];
    };
    [cookie, csrf] = await sign("clinician@harbor.demo");
    [adminCookie, adminCsrf] = await sign("admin@harbor.demo");
  });
  afterAll(async () => {
    setTranscriber(undefined);
    await new Promise((r) => app.close(r));
    await new Promise((r) => fake.close(r));
    await w.db.close();
  });
  const post = (path: string, body: Record<string, string>, admin = false) =>
    fetch(base + path, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: admin ? adminCookie : cookie, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...body, _csrf: admin ? adminCsrf : csrf }),
    });
  async function upload(bytes: Buffer | string, name: string, type: string): Promise<number> {
    const p = (
      await within(w, w.orgA, (q) => q("SELECT p.id AS pid, u.id AS uid FROM patients p, users u WHERE u.role = 'clinician' LIMIT 1"))
    )[0];
    const form = new FormData();
    for (const [k, v] of Object.entries({
      _csrf: csrf,
      patientId: String(p.pid),
      clinicianId: String(p.uid),
      visitDate: "2026-12-01",
      visitType: "telehealth",
      transcript: "",
    }))
      form.append(k, v);
    form.append("file", new Blob([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], { type }), name);
    const r = await fetch(`${base}/visits`, { method: "POST", redirect: "manual", headers: { cookie }, body: form });
    expect(r.status).toBe(302);
    return Number(r.headers.get("location")!.match(/visits\/(\d+)/)![1]);
  }

  it("a caption file makes a visit with times; naming the speakers is logged; each drafted line then shows when it was said", async () => {
    const vid = await upload(VTT, "call.vtt", "text/vtt");
    let v = (
      await within(w, w.orgA, (q) => q("SELECT transcript, transcript_source, transcript_marks FROM visits WHERE id = $1", [vid]))
    )[0];
    expect(v.transcript_source).toBe("file");
    expect(v.transcript_marks).toHaveLength(4);
    let html = await (await fetch(`${base}/visits/${vid}`, { headers: { cookie } })).text();
    expect(html).toContain("Who is speaking");
    expect(html).toContain('name="speaker:Speaker 1"');
    const r = await post(`/visits/${vid}/speakers`, { "speaker:Speaker 1": "Clinician", "speaker:Speaker 2": "Patient" });
    expect(decodeURIComponent(r.headers.get("location")!)).toContain("Speakers renamed on 4 lines.");
    v = (await within(w, w.orgA, (q) => q("SELECT transcript, transcript_marks FROM visits WHERE id = $1", [vid])))[0];
    expect(v.transcript.startsWith("Clinician: What brings you in today?\nPatient: My ankle")).toBe(true);
    for (const m of v.transcript_marks) expect(/^(Clinician|Patient): /.test(v.transcript.slice(m.at))).toBe(true);
    const audit = await within(w, w.orgA, (q) =>
      q(
        "SELECT u.name, e.detail, e.at IS NOT NULL AS timed FROM audit_events e JOIN users u ON u.id = e.user_id WHERE e.action = 'edit_visit' AND e.subject_id = $1",
        [vid],
      ),
    );
    expect(audit).toEqual([{ name: "Dr. Robin Vale", detail: "details and transcript", timed: true }]);

    // The stand-in has no recording for this made-up call, and says so. Nothing is drafted.
    const refused = await post(`/visits/${vid}/draft`, { format: "soap" });
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain("The stand-in is not a model.");
    expect(await within(w, w.orgA, (q) => q("SELECT 1 FROM notes WHERE visit_id = $1", [vid]))).toHaveLength(0);
    // The clinician is a choice among the labels the transcript has; a label it does not have is refused.
    expect((await post(`/visits/${vid}/speakers`, { clinician: "Nurse" })).status).toBe(400);
    expect((await post(`/visits/${vid}/speakers`, { clinician: "Clinician" })).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT clinician_label FROM visits WHERE id = $1", [vid])))[0].clinician_label).toBe(
      "Clinician",
    );
    // With a model (a scripted one here), each drafted line shows when it was said.
    setModel(
      llmModel("scripted", false, async (_s, _u, schema) =>
        schema.parse({
          items: [
            { section: "objective", text: "Blood pressure 118/76.", quote: "Your blood pressure is 118 over 76." },
            { section: "plan", text: "Follow up in two weeks.", quote: "Let us follow up in two weeks." },
          ],
          medications: [],
          vitals: [],
          problems: [],
          planItems: [],
        }),
      ),
    );
    expect((await post(`/visits/${vid}/draft`, { format: "soap" })).status).toBe(302);
    setModel(standinModel());
    html = await (await fetch(`${base}/visits/${vid}`, { headers: { cookie } })).text();
    expect(html).toContain("Said by the clinician and not used in the note");
    expect(html).toContain("I think this is a sprain.");
    expect(html).toContain('data-seconds="72"');
    expect(html).toContain('<span class="tag">at 1:12</span>');
    expect(html).toContain('<span class="tag">at 2:03</span>');
    expect(html).not.toContain("Who is speaking"); // not once a note is drafted
    expect((await post(`/visits/${vid}/speakers`, { "speaker:Clinician": "Doctor" })).status).toBe(409); // the transcript is fixed once a note is drafted
  });

  it("the word list is sent to the transcriber as a hint and applied to what comes back", async () => {
    expect((await post("/settings/vocabulary", { vocabulary: "Lisinopril" })).status).toBe(403); // not an admin
    expect((await post("/settings/vocabulary", { vocabulary: "Lisinopril\n\n  Harbor Street  \n" }, true)).status).toBe(302);
    expect((await within(w, w.orgA, (q) => q("SELECT vocabulary FROM orgs")))[0].vocabulary).toBe("Lisinopril\nHarbor Street");
    setTranscriber(
      openAiCompatibleTranscriber(`http://127.0.0.1:${(fake.address() as { port: number }).port}/v1`, "", "made-up-model", 30),
    );
    const vid = await upload(demoRecording("kneePain"), "visit.wav", "audio/wav");
    expect(sent.at(-1)).toContain('name="prompt"');
    expect(sent.at(-1)).toContain("Lisinopril, Harbor Street");
    expect(sent.at(-1)).toContain("verbose_json");
    const v = (await within(w, w.orgA, (q) => q("SELECT transcript, transcript_marks FROM visits WHERE id = $1", [vid])))[0];
    expect(v.transcript).toBe("Speaker 1: The patient takes Lisinopril every day.\nSpeaker 2: Yes, every morning with water.");
    expect(v.transcript_marks).toBeNull(); // a respelling moved the words, so the times are not kept
    expect(
      (await within(w, w.orgA, (q) => q("SELECT detail FROM audit_events WHERE action = 'create_visit' AND subject_id = $1", [vid])))[0]
        .detail,
    ).toContain("1 word respelled from the organisation's list");
    await post("/settings/vocabulary", { vocabulary: "" }, true);
    const timed = await upload(demoRecording("kneePain"), "visit2.wav", "audio/wav");
    expect((await within(w, w.orgA, (q) => q("SELECT transcript_marks FROM visits WHERE id = $1", [timed])))[0].transcript_marks).toEqual([
      { at: 0, seconds: 0.4 },
      { at: 51, seconds: 6.2 },
    ]);
    setTranscriber(standinTranscriber());
  });

  it("a visit saved as dictation is drafted as dictation: the model is told the speaker is the author, and the page says so", async () => {
    setTranscriber(standinTranscriber());
    const p = (
      await within(w, w.orgA, (q) => q("SELECT p.id AS pid, u.id AS uid FROM patients p, users u WHERE u.role = 'clinician' LIMIT 1"))
    )[0];
    const said =
      "History. Cough for a week, worse at night. Exam. Lungs clear on both sides. Assessment. Likely viral cough. Plan. Fluids and rest.";
    const r = await post("/visits", {
      patientId: String(p.pid),
      clinicianId: String(p.uid),
      visitDate: "2026-12-01",
      visitType: "office",
      transcriptKind: "dictation",
      transcript: said,
    });
    const vid = Number(r.headers.get("location")!.match(/visits\/(\d+)/)![1]);
    expect((await within(w, w.orgA, (q) => q("SELECT transcript_kind FROM visits WHERE id = $1", [vid])))[0].transcript_kind).toBe(
      "dictation",
    );
    let asked = "";
    setModel(
      llmModel("scripted", false, async (_s, user, schema) => {
        asked = user;
        return schema.parse({
          items: [{ section: "assessment", text: "Likely viral cough.", quote: "Likely viral cough." }],
          medications: [],
          vitals: [],
          problems: [],
          planItems: [],
        });
      }),
    );
    expect((await post(`/visits/${vid}/draft`, { format: "soap" })).status).toBe(302);
    setModel(standinModel());
    expect(asked).toContain("is the clinician dictating their own SOAP note");
    const items = await within(w, w.orgA, (q) =>
      q("SELECT i.section, i.source FROM note_items i JOIN notes n ON n.id = i.note_id WHERE n.visit_id = $1", [vid]),
    );
    expect(items).toEqual([{ section: "assessment", source: "transcript" }]);
    expect(await (await fetch(`${base}/visits/${vid}`, { headers: { cookie } })).text()).toContain(
      "This is the clinician's own dictation, not a conversation.",
    );
  });

  it("can be added to a phone's home screen, and the worker keeps no page with anyone's data", async () => {
    const m = await (await fetch(`${base}/manifest.webmanifest`)).json();
    expect(m).toMatchObject({ name: "Scribe", display: "standalone", start_url: "/" });
    expect((await fetch(`${base}/icon.svg`)).headers.get("content-type")).toContain("image/svg+xml");
    const sw = await (await fetch(`${base}/sw.js`)).text();
    expect(sw).toContain("KEEP=['/app.css','/offline']");
    expect(sw).not.toMatch(/cache\.put|c\.put/); // nothing fetched later is ever stored
    const offline = await (await fetch(`${base}/offline`)).text();
    expect(offline).toContain("Scribe keeps nothing about patients on this device");
    const page = await fetch(`${base}/visits/new`, { headers: { cookie } });
    expect(page.headers.get("cache-control")).toBe("no-store");
    expect(await page.text()).toContain('<link rel="manifest" href="/manifest.webmanifest">');
  });

  it("the new-visit page offers recording in the browser with the organisation's own reminder, and only this site may use the microphone", async () => {
    expect((await post("/settings/consent", { consent: "x" })).status).toBe(403);
    expect((await post("/settings/consent", { consent: "  " }, true)).status).toBe(400);
    expect(
      (await post("/settings/consent", { consent: "Tell the patient the visit is recorded and note their agreement in the chart." }, true))
        .status,
    ).toBe(302);
    const r = await fetch(`${base}/visits/new`, { headers: { cookie } });
    expect(r.headers.get("permissions-policy")).toBe("microphone=(self), camera=(), geolocation=()");
    const html = await r.text();
    expect(html).toContain('<div id="recorder" class="recorder" data-recording="idle">');
    expect(html).toContain("Tell the patient the visit is recorded and note their agreement in the chart.");
    for (const b of ["start", "pause", "resume", "stop", "discard"]) expect(html).toContain(`data-do="${b}"`);
    expect(html).toContain('<script src="/record.js"></script>');
    const js = await (await fetch(`${base}/record.js`)).text();
    expect(js).toContain("MediaRecorder");
    expect(await fetch(`${base}/app.css`).then((x) => x.text())).toContain("[hidden]{display:none!important}");
  });

  it("recordings follow the organisation's rule: not kept, kept for some days and then removed, or kept; a kept one plays back and each play is logged", async () => {
    setTranscriber(standinTranscriber());
    expect((await post("/settings/recordings", { policy: "days", days: "0" }, true)).status).toBe(400);
    expect((await post("/settings/recordings", { policy: "sometimes" }, true)).status).toBe(400);
    const none = await upload(demoRecording("soreThroat"), "a.wav", "audio/wav");
    expect((await fetch(`${base}/visits/${none}/recording`, { headers: { cookie } })).status).toBe(404);
    expect((await post("/settings/recordings", { policy: "days", days: "30" }, true)).status).toBe(302);
    const kept = await upload(demoRecording("soreThroat"), "b.wav", "audio/wav");
    const play = await fetch(`${base}/visits/${kept}/recording`, { headers: { cookie } });
    expect([play.status, play.headers.get("content-type")]).toEqual([200, "audio/wav"]);
    expect(Buffer.from(await play.arrayBuffer()).equals(demoRecording("soreThroat"))).toBe(true);
    expect(await (await fetch(`${base}/visits/${kept}`, { headers: { cookie } })).text()).toContain(
      `<audio id="recording" controls preload="none" src="/visits/${kept}/recording"`,
    );
    expect(
      await within(w, w.orgA, (q) => q("SELECT 1 FROM audit_events WHERE action = 'play_recording' AND subject_id = $1", [kept])),
    ).toHaveLength(1);
    const other = await fetch(`${base}/login`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ email: "clinician@northgate.demo", password: DEMO_PASSWORD }),
    });
    expect(
      (await fetch(`${base}/visits/${kept}/recording`, { headers: { cookie: (other.headers.get("set-cookie") ?? "").split(";")[0] } }))
        .status,
    ).toBe(404);

    expect(await purgeRecordings(w.db)).toBe(0); // not old enough yet
    await w.db.q("UPDATE recordings SET created_at = now() - interval '31 days' WHERE visit_id = $1", [kept]);
    // Another organisation that keeps recordings for good is never touched by the purge.
    await w.db.q("UPDATE orgs SET recording_policy = 'keep' WHERE id = $1", [w.orgB]);
    const b = (await w.db.q("SELECT v.id AS vid FROM visits v WHERE v.org_id = $1 LIMIT 1", [w.orgB]))[0];
    await w.db.q(
      "INSERT INTO recordings (org_id, visit_id, file_name, bytes, transcribed_by, created_at) VALUES ($1,$2,'old.wav',$3,'test', now() - interval '900 days')",
      [w.orgB, b.vid, demoRecording("asthmaCheck")],
    );
    expect(await purgeRecordings(w.db)).toBe(1);
    expect((await fetch(`${base}/visits/${kept}/recording`, { headers: { cookie } })).status).toBe(404);
    expect(await within(w, w.orgB, (q) => q("SELECT 1 FROM recordings"))).toHaveLength(1);
    expect((await within(w, w.orgA, (q) => q("SELECT detail FROM audit_events WHERE action = 'purge_recordings'")))[0].detail).toBe(
      "1 recording past the keep time removed",
    );
    expect(await purgeRecordings(w.db)).toBe(0);
  });
});
