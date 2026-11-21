/**
 * TURNING A RECORDING INTO A TRANSCRIPT. One small interface, three ways behind it. After this step
 * a recorded visit follows exactly the same flow as a typed one: draft, check, review, sign.
 *
 *   standin            no key, no network. NOT speech recognition: it only knows the made-up demo
 *                      recordings (server/demo/recordings.ts) and refuses anything else plainly.
 *   openai-compatible  any server with the OpenAI audio transcription API, which includes a Whisper
 *                      server running on the organisation's own hardware.
 */
import { createHash } from "node:crypto";
import { env } from "../env";
import { demoRecording, DEMO_RECORDING_KEYS } from "../demo/recordings";
import { DEMO_VISITS } from "../demo/visits";
import { isLocalUrl } from "../model/llm";

export interface Transcriber {
  name: string;
  /** True when the recording is sent to a service outside this server. */
  leavesServer: boolean;
  /** `hints`: the organisation's own words (names of medicines, clinics, people), to help the transcriber spell them. */
  transcribe(audio: Buffer, fileName: string, mimeType?: string, hints?: string): Promise<Heard>;
}
/** What a transcriber hands back: the words, and when it can, the time each stretch was said. */
type Heard = { text: string; segments?: Array<{ seconds: number; text: string }> };

export class CannotTranscribe extends Error {
  status = 400;
}

export const MAX_AUDIO_MB = 50;
const AUDIO_EXT = ["wav", "mp3", "m4a", "mp4", "webm", "ogg", "oga", "flac", "aac"];
export function isAudio(fileName: string, mimeType?: string): boolean {
  return (mimeType ?? "").startsWith("audio/") || AUDIO_EXT.includes((fileName.split(".").pop() ?? "").toLowerCase());
}

const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

export function standinTranscriber(): Transcriber {
  const known = new Map(DEMO_RECORDING_KEYS.map((k) => [sha(demoRecording(k)), DEMO_VISITS[k].transcript]));
  return {
    name: "stand-in (not speech recognition)",
    leavesServer: false,
    async transcribe(audio) {
      const text = known.get(sha(audio));
      if (!text)
        throw new CannotTranscribe(
          "The stand-in transcriber cannot hear. It only knows the made-up demo recordings. Set a transcriber in .env (TRANSCRIBE_PROVIDER), or paste the transcript.",
        );
      return { text };
    },
  };
}

const ranOutOfTime = (e: unknown): boolean => e instanceof Error && e.name === "TimeoutError";

export function openAiCompatibleTranscriber(baseUrl: string, apiKey: string, model: string, timeoutSeconds: number): Transcriber {
  if (!baseUrl || !model) throw new Error("TRANSCRIBE_BASE_URL and TRANSCRIBE_MODEL are needed for an openai-compatible transcriber.");
  const tookTooLong = new CannotTranscribe(`The transcription server did not answer within ${timeoutSeconds} seconds. Nothing was saved.`);
  return {
    name: `openai-compatible:${model}`,
    leavesServer: !isLocalUrl(baseUrl),
    async transcribe(audio, fileName, mimeType, hints) {
      const form = new FormData();
      form.append("model", model);
      form.append("response_format", "verbose_json");
      if (hints?.trim()) form.append("prompt", hints.trim().split("\n").join(", "));
      form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "application/octet-stream" }), fileName || "recording");
      let res: Response;
      try {
        res = await fetch(`${baseUrl.replace(/\/+$/, "")}/audio/transcriptions`, {
          method: "POST",
          headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
          body: form,
          signal: AbortSignal.timeout(timeoutSeconds * 1000),
        });
      } catch (e) {
        if (ranOutOfTime(e)) throw tookTooLong;
        throw new CannotTranscribe("The transcription server could not be reached. Nothing was saved.");
      }
      if (!res.ok) throw new CannotTranscribe(`The transcription server answered ${res.status}. Nothing was saved.`);
      const body = (await res.json().catch((e: unknown) => {
        throw ranOutOfTime(e) ? tookTooLong : e;
      })) as { text?: unknown; segments?: Array<{ start?: unknown; text?: unknown }> };
      const text = String(body.text ?? "").trim();
      if (!text) throw new CannotTranscribe("The transcription came back empty. Nothing was saved.");
      const segments = Array.isArray(body.segments)
        ? body.segments
            .filter((x) => typeof x?.start === "number" && typeof x?.text === "string")
            .map((x) => ({ seconds: x.start as number, text: x.text as string }))
        : undefined;
      return { text, ...(segments?.length ? { segments } : {}) };
    },
  };
}

let chosen: Transcriber | undefined;
export function getTranscriber(): Transcriber {
  if (chosen) return chosen;
  const t = env.transcribe;
  chosen =
    t.provider === "openai-compatible" ? openAiCompatibleTranscriber(t.baseUrl, t.apiKey, t.model, t.timeoutSeconds) : standinTranscriber();
  return chosen;
}
/** For tests. */
export function setTranscriber(t: Transcriber | undefined): void {
  chosen = t;
}

// ONE RECORDING AT A TIME. Transcription is the heaviest thing this server does; on a modest machine two at
// once would starve everything else. Each job waits for the one before it.
let line: Promise<unknown> = Promise.resolve();
let waitingNow = 0;
export const transcriptionsWaiting = (): number => waitingNow;
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  waitingNow++;
  const run = line.then(job, job).finally(() => {
    waitingNow--;
  });
  line = run.catch(() => {});
  return run;
}
