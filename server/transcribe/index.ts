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
  transcribe(audio: Buffer, fileName: string, mimeType?: string): Promise<string>;
}

export class CannotTranscribe extends Error { status = 400; }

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
      if (!text) throw new CannotTranscribe("The stand-in transcriber cannot hear. It only knows the made-up demo recordings. Set a transcriber in .env (TRANSCRIBE_PROVIDER), or paste the transcript.");
      return text;
    },
  };
}

export function openAiCompatibleTranscriber(baseUrl: string, apiKey: string, model: string): Transcriber {
  if (!baseUrl || !model) throw new Error("TRANSCRIBE_BASE_URL and TRANSCRIBE_MODEL are needed for an openai-compatible transcriber.");
  return {
    name: `openai-compatible:${model}`,
    leavesServer: !isLocalUrl(baseUrl),
    async transcribe(audio, fileName, mimeType) {
      const form = new FormData();
      form.append("model", model);
      form.append("response_format", "json");
      form.append("file", new Blob([new Uint8Array(audio)], { type: mimeType || "application/octet-stream" }), fileName || "recording");
      let res: Response;
      try {
        res = await fetch(`${baseUrl.replace(/\/+$/, "")}/audio/transcriptions`, { method: "POST", headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {}, body: form });
      } catch { throw new CannotTranscribe("The transcription server could not be reached. Nothing was saved."); }
      if (!res.ok) throw new CannotTranscribe(`The transcription server answered ${res.status}. Nothing was saved.`);
      const text = String(((await res.json()) as { text?: unknown }).text ?? "").trim();
      if (!text) throw new CannotTranscribe("The transcription came back empty. Nothing was saved.");
      return text;
    },
  };
}

let chosen: Transcriber | undefined;
export function getTranscriber(): Transcriber {
  if (chosen) return chosen;
  const t = env.transcribe;
  chosen = t.provider === "openai-compatible" ? openAiCompatibleTranscriber(t.baseUrl, t.apiKey, t.model) : standinTranscriber();
  return chosen;
}
/** For tests. */
export function setTranscriber(t: Transcriber | undefined): void { chosen = t; }
