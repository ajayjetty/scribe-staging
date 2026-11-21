/** Which model is in use. Chosen once, from the settings in server/env.ts. */
import { env } from "../env";
import { anthropicModel, openAiCompatibleModel } from "./llm";
import { standinModel } from "./standin";
import type { Model } from "./types";

let chosen: Model | undefined;

export function getModel(): Model {
  if (chosen) return chosen;
  const m = env.model;
  if (m.provider === "anthropic") {
    if (!m.apiKey)
      throw new Error("MODEL_PROVIDER is anthropic but MODEL_API_KEY is empty. Set it in .env, or use MODEL_PROVIDER=standin.");
    chosen = anthropicModel(m.apiKey, m.name, m.timeoutSeconds);
  } else if (m.provider === "openai-compatible") {
    chosen = openAiCompatibleModel(m.baseUrl, m.apiKey, m.name, m.timeoutSeconds);
  } else {
    chosen = standinModel();
  }
  return chosen;
}

/** For tests. */
export function setModel(model: Model | undefined): void {
  chosen = model;
}
