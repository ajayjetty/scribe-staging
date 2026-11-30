/** Task 43: a recording sent in parts goes on after a dropped connection, is checked whole, and leaves no audio behind. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import type { Server } from "node:http";
import { within, world, type World } from "./helpers";
import { createApp } from "../server/app";
import { loadSecret } from "../server/auth";
import { demoRecording, DEMO_RECORDING_KEYS } from "../server/demo/recordings";
import { DEMO_PASSWORD } from "../server/demo/seed";
import { DEMO_VISITS } from "../server/demo/visits";
import type { User } from "../server/notes";
import { setTranscriber, standinTranscriber } from "../server/transcribe";
import { addPart, beginUpload, emptyOldUploads, PART_BYTES, wholeUpload } from "../server/uploads";

let w: World, server: Server, base: string, doc: User, staff: User;
const KEY = DEMO_RECORDING_KEYS[0];
const audio = demoRecording(KEY);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const about = (b: Buffer, name = "visit.wav") => ({ name, mime: "audio/wav", size: String(b.length), sha256: sha(b) });
const inA = <T>(fn: Parameters<typeof within<T>>[2]): Promise<T> => within(w, w.orgA, fn);
let cookie = "",
  csrf = "";

beforeAll(async () => {
  w = await world();
  await loadSecret(w.db);
  setTranscriber(standinTranscriber());
  server = createApp(w.db).listen(0);
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  doc = await w.user(w.orgA, "clinician");
  staff = await w.user(w.orgA, "staff");
  const r = await fetch(`${base}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email: doc.email, password: DEMO_PASSWORD }),
  });
  cookie = (r.headers.get("set-cookie") ?? "").split(";")[0];
  csrf = (await (await fetch(`${base}/account`, { headers: { cookie } })).text()).match(/name="_csrf" value="([^"]+)"/)![1];
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await w.db.close();
});

const begin = (b: Buffer) =>
  fetch(`${base}/uploads`, {
    method: "POST",
    headers: { cookie, "x-csrf-token": csrf, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(about(b)),
  });
const part = (id: number, start: number, bytes: Buffer, token = csrf) =>
  fetch(`${base}/uploads/${id}/parts?start=${start}`, {
    method: "POST",
    headers: { cookie, "x-csrf-token": token, "content-type": "application/octet-stream" },
    body: new Uint8Array(bytes),
  });

describe("a recording in parts, over HTTP", () => {
  it("goes on from the last part after the connection is lost, becomes a visit, and leaves no audio in the upload", async () => {
    const third = Math.floor(audio.length / 3);
    const first = (await (await begin(audio)).json()) as { id: number; received: number; part: number };
    expect([first.received, first.part]).toEqual([0, PART_BYTES]);
    expect(await (await part(first.id, 0, audio.subarray(0, third))).json()).toEqual({ received: third });
    // The connection is lost here. The page asks again: same upload, and how much of it arrived.
    const again = (await (await begin(audio)).json()) as { id: number; received: number };
    expect(again).toMatchObject({ id: first.id, received: third });
    // A part that had arrived, sent again because its answer was lost, is not kept twice.
    expect(await (await part(first.id, 0, audio.subarray(0, third))).json()).toEqual({ received: third });
    expect((await part(first.id, third + 5, audio.subarray(third + 5))).status).toBe(400); // a gap is refused
    const early = await saveVisit(first.id);
    expect(await early.text()).toContain("The recording has not all arrived yet. Go on with the upload.");
    expect(await (await part(first.id, third, audio.subarray(third))).json()).toEqual({ received: audio.length });

    const saved = await saveVisit(first.id);
    expect(saved.status).toBe(302);
    const vid = Number(saved.headers.get("location")!.match(/\/visits\/(\d+)/)![1]);
    const row = (await inA((q) => q("SELECT transcript, transcript_source FROM visits WHERE id = $1", [vid])))[0];
    expect(row).toEqual({ transcript: DEMO_VISITS[KEY].transcript, transcript_source: "audio" });
    const left = (
      await inA((q) => q("SELECT coalesce(sum(length(bytes)), 0)::int AS n FROM upload_parts WHERE upload_id = $1", [first.id]))
    )[0].n;
    expect(left).toBe(0);
    expect(await (await saveVisit(first.id)).text()).toContain("That upload was not found, or is finished.");
  });

  it("needs the session's own token on every part", async () => {
    const b = (await (await begin(Buffer.concat([audio, Buffer.from("x")]))).json()) as { id: number };
    expect((await part(b.id, 0, Buffer.from("x"), "wrong")).status).toBe(403);
  });
});

async function saveVisit(uploadId: number): Promise<Response> {
  const patient = (await inA((q) => q("SELECT id FROM patients ORDER BY id LIMIT 1")))[0].id;
  const form = new FormData();
  for (const [k, v] of Object.entries({
    _csrf: csrf,
    patientId: patient,
    clinicianId: doc.id,
    visitDate: "2026-11-29",
    visitType: "office",
    uploadId,
  }))
    form.append(k, String(v));
  return fetch(`${base}/visits`, { method: "POST", redirect: "manual", headers: { cookie }, body: form });
}

describe("what is refused", () => {
  it("what is not a recording, has no size or fingerprint, or is too large", async () => {
    const go = (over: Record<string, string>) => inA((q) => beginUpload(q, doc, { ...about(audio), ...over }));
    await expect(go({ name: "notes.pdf", mime: "application/pdf" })).rejects.toThrow("Only a recording can be uploaded in parts.");
    await expect(go({ size: "lots" })).rejects.toThrow("The size of the recording is needed.");
    await expect(go({ size: String(10 ** 9) })).rejects.toThrow("That recording is larger than");
    await expect(go({ sha256: "zz" })).rejects.toThrow("The fingerprint of the recording is needed.");
  });

  it("another person, another organisation, a part too large, and a recording that is not the one promised", async () => {
    const other = Buffer.from("other bytes");
    const { id } = await inA((q) => beginUpload(q, doc, about(other)));
    await expect(inA((q) => addPart(q, staff, id, 0, other))).rejects.toThrow("That upload was not found, or is finished.");
    await expect(within(w, w.orgB, (q) => addPart(q, doc, id, 0, other))).rejects.toThrow("That upload was not found, or is finished.");
    await expect(inA((q) => addPart(q, doc, id, 0, Buffer.alloc(PART_BYTES + 1)))).rejects.toThrow(
      "A part of a recording is between 1 byte and 1 MB.",
    );
    await expect(inA((q) => addPart(q, doc, id, 3, Buffer.from("x")))).rejects.toThrow("That part does not follow the one before it.");
    await inA((q) => addPart(q, doc, id, 0, Buffer.from("wrong bytes")));
    await expect(inA((q) => wholeUpload(q, doc, id))).rejects.toThrow(
      "The recording that arrived is not the one that was sent. Upload it again.",
    );
  });

  it("an upload nobody finished within a day loses its audio and cannot be used", async () => {
    const b = Buffer.from("left behind");
    const { id } = await inA((q) => beginUpload(q, doc, about(b)));
    await inA((q) => addPart(q, doc, id, 0, b));
    await w.db.q("UPDATE uploads SET created_at = now() - interval '25 hours' WHERE id = $1", [id]);
    expect(await emptyOldUploads(w.db)).toBe(1);
    expect((await w.db.q("SELECT length(bytes) AS n FROM upload_parts WHERE upload_id = $1", [id]))[0].n).toBe(0);
    await expect(inA((q) => wholeUpload(q, doc, id))).rejects.toThrow("That upload was not found, or is finished.");
  });
});
