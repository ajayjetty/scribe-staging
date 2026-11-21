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
  },
  /** Turning a recording into a transcript. See server/transcribe/index.ts. */
  transcribe: {
    provider: (str("TRANSCRIBE_PROVIDER", "standin") || "standin") as "standin" | "openai-compatible",
    apiKey: str("TRANSCRIBE_API_KEY"),
    model: str("TRANSCRIBE_MODEL"),
    baseUrl: str("TRANSCRIBE_BASE_URL"),
  },
  /** 1 keeps each uploaded recording in the database beside its visit. Default: the recording is dropped once its transcript is saved. */
  keepRecordings: str("KEEP_RECORDINGS") === "1",
};
