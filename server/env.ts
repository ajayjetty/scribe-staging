/** Every setting the app reads, in one place. The model key is read here and nowhere else. */
import { existsSync, readFileSync } from "node:fs";

// A small .env reader, so there is one place for settings and no extra package.
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const str = (name: string, fallback = ""): string => (process.env[name] ?? fallback).trim();

export const env = {
  port: Number(str("PORT", "3000")),
  /** Empty: an in-process database kept in ./data (the no-Docker demo). Set: a real Postgres. */
  databaseUrl: str("DATABASE_URL"),
  dataDir: str("DATA_DIR", "./data/pg"),
  /** Loads made-up demo organisations, people, patients and visits on an empty database, and shows the demo sign-ins. */
  demoMode: str("DEMO_MODE") === "1",
  /** Signs the session cookie. Empty: one is made on first start and kept in the database. */
  sessionSecret: str("SESSION_SECRET"),
  /** Set to 1 when the app sits behind a reverse proxy that sets X-Forwarded-For and X-Forwarded-Proto. */
  trustProxy: str("TRUST_PROXY") === "1",
  model: {
    provider: (str("MODEL_PROVIDER", "standin") || "standin") as "standin" | "anthropic" | "openai-compatible",
    apiKey: str("MODEL_API_KEY"),
    name: str("MODEL_NAME"),
    baseUrl: str("MODEL_BASE_URL"),
    /** What you pay your model provider, in US dollars per million tokens. Empty: cost is recorded as unknown. */
    priceInPerMillion: str("MODEL_PRICE_IN_PER_MTOK") === "" ? null : Number(str("MODEL_PRICE_IN_PER_MTOK")),
    priceOutPerMillion: str("MODEL_PRICE_OUT_PER_MTOK") === "" ? null : Number(str("MODEL_PRICE_OUT_PER_MTOK")),
    /** How long one request to the model may take before the person is told it did not answer. */
    timeoutSeconds: Number(str("MODEL_TIMEOUT_SECONDS", "300")),
  },
  /** Turning a recording into a transcript. See server/transcribe/index.ts. */
  transcribe: {
    provider: (str("TRANSCRIBE_PROVIDER", "standin") || "standin") as "standin" | "openai-compatible",
    apiKey: str("TRANSCRIBE_API_KEY"),
    model: str("TRANSCRIBE_MODEL"),
    baseUrl: str("TRANSCRIBE_BASE_URL"),
    /** How long one recording may take to transcribe before the person is told the server did not answer. */
    timeoutSeconds: Number(str("TRANSCRIBE_TIMEOUT_SECONDS", "600")),
  },
  /** 1 keeps each uploaded recording in the database beside its visit. Default: the recording is dropped once its transcript is saved. */
  keepRecordings: str("KEEP_RECORDINGS") === "1",
};

/**
 * What must be true before the server will start for real use. Demo mode is forgiving so that one command
 * works; real use is not. Returns the problems in plain words; an empty list means go.
 */
export function startupProblems(e: typeof env): string[] {
  const out: string[] = [];
  if (!e.demoMode) {
    if (!e.sessionSecret)
      out.push(
        "SESSION_SECRET is not set. For real use the key that signs sessions must come from you (at least 32 characters), not be made up and kept in the database. Set it in .env.",
      );
    else if (e.sessionSecret.length < 32) out.push("SESSION_SECRET is shorter than 32 characters. Use a long random value.");
  }
  if (e.model.provider === "anthropic" && !e.model.apiKey) out.push("MODEL_PROVIDER is anthropic but MODEL_API_KEY is empty.");
  if (e.model.provider === "openai-compatible" && (!e.model.baseUrl || !e.model.name))
    out.push("MODEL_PROVIDER is openai-compatible but MODEL_BASE_URL or MODEL_NAME is empty.");
  if (e.transcribe.provider === "openai-compatible" && (!e.transcribe.baseUrl || !e.transcribe.model))
    out.push("TRANSCRIBE_PROVIDER is openai-compatible but TRANSCRIBE_BASE_URL or TRANSCRIBE_MODEL is empty.");
  for (const [name, v] of [
    ["MODEL_PRICE_IN_PER_MTOK", e.model.priceInPerMillion],
    ["MODEL_PRICE_OUT_PER_MTOK", e.model.priceOutPerMillion],
  ] as const) {
    if (v !== null && (!Number.isFinite(v) || v < 0))
      out.push(`${name} is not a price. Give a number of US dollars per million tokens, or leave it empty.`);
  }
  for (const [name, v] of [
    ["MODEL_TIMEOUT_SECONDS", e.model.timeoutSeconds],
    ["TRANSCRIBE_TIMEOUT_SECONDS", e.transcribe.timeoutSeconds],
  ] as const) {
    if (!Number.isFinite(v) || v < 1) out.push(`${name} is not a number of seconds. Give a whole number of 1 or more, or leave it out.`);
  }
  if (!["standin", "anthropic", "openai-compatible"].includes(e.model.provider))
    out.push(`MODEL_PROVIDER is "${e.model.provider}", which is not one of: standin, anthropic, openai-compatible.`);
  if (!["standin", "openai-compatible"].includes(e.transcribe.provider))
    out.push(`TRANSCRIBE_PROVIDER is "${e.transcribe.provider}", which is not one of: standin, openai-compatible.`);
  return out;
}
