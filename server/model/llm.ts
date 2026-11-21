/**
 * A real model, behind one small function: "answer this in this JSON shape". Two ways to reach one:
 * Anthropic (the builder's own key) and any server that speaks the OpenAI chat API, which includes
 * a model running on the organisation's own hardware.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { FORMATS, type NoteFormat } from "../kinds";
import { codesSchema, draftSchema, plainSchema, type CatalogCode, type Model } from "./types";

type Ask = <S extends z.ZodTypeAny>(system: string, user: string, schema: S) => Promise<z.infer<S>>;

const RULES = `You are a documentation tool for a clinician. You write down what was said in a visit. You are not the clinician.
Rules that always hold:
- Write only what the transcript says. Never add a finding, a value, a diagnosis, a medication or advice that was not said.
- You give no medical advice and make no diagnosis. An assessment line records what the clinician said their assessment was, in their words.
- Every item carries "quote": the exact words copied from the source that it came from, character for character, one continuous run. Code will look for those words; an item whose words are not found is flagged to the clinician.
- If something was not said, leave it out or use null. Never guess.`;

export function draftPrompt(transcript: string, format: NoteFormat): { system: string; user: string } {
  const f = FORMATS[format];
  return {
    system: RULES,
    user: `Draft a ${f.label} note from the visit transcript below.

Sections (use the key):
${f.sections.map((s) => `- ${s.key}: ${s.label}`).join("\n")}

Write each section as short separate lines in "items", one fact per line. Also list, each with its quote:
- medications mentioned as current, started, changed or stopped (dose as a number and a unit when said)
- vitals that were said aloud (blood pressure: value is the first number, value2 the second)
- problems the clinician named as their assessment
- planItems: referrals, anything that needs prior authorization, follow up, tests, medication changes, instructions

<transcript>
${transcript}
</transcript>`,
  };
}

export function llmModel(name: string, leavesServer: boolean, ask: Ask): Model {
  return {
    name, leavesServer,
    async draft(transcript, format) {
      const p = draftPrompt(transcript, format);
      return ask(p.system, p.user, draftSchema);
    },
    async plain(noteLines) {
      const r = await ask(RULES, `Restate these lines of a signed clinical note for the patient, in plain everyday words, one sentence per line. Keep every number, name, dose and date exactly as written. Add nothing that is not in the note. For each sentence give "quote": the exact words of the note line it restates.

<note>
${noteLines.join("\n")}
</note>`, plainSchema);
      return r.lines;
    },
    async codes(noteLines, catalog) {
      const r = await ask(RULES, `From the code list below, pick the codes that the signed note's own words may support. These are suggestions for a person to accept or reject. Pick only from the list. For each pick give "quote": the exact words of the note that support it. If nothing in the list fits, return an empty list.

<codes>
${catalog.map((c) => `${c.code}: ${c.description}`).join("\n")}
</codes>

<note>
${noteLines.join("\n")}
</note>`, codesSchema);
      return r.picks;
    },
  };
}

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

export function anthropicModel(apiKey: string, modelName: string): Model {
  const client = new Anthropic({ apiKey });
  const model = modelName || DEFAULT_ANTHROPIC_MODEL;
  const ask: Ask = async (system, user, schema) => {
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      system,
      messages: [{ role: "user", content: user }],
      output_config: { format: zodOutputFormat(schema as any) },
    });
    if (response.stop_reason === "refusal") throw new Error("The model declined this request. Nothing was drafted.");
    if (response.stop_reason === "max_tokens" || response.parsed_output == null) throw new Error("The model's answer was cut off or could not be read. Nothing was drafted. Try again.");
    return schema.parse(response.parsed_output);
  };
  return llmModel(`anthropic:${model}`, true, ask);
}

/** A base URL on this machine or a private network address: the transcript stays inside. Anything else leaves. */
export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "::1" || h === "[::1]" || /^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)
      || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".");
  } catch { return false; }
}

export function openAiCompatibleModel(baseUrl: string, apiKey: string, modelName: string): Model {
  if (!baseUrl || !modelName) throw new Error("MODEL_BASE_URL and MODEL_NAME are needed for an openai-compatible model.");
  const ask: Ask = async (system, user, schema) => {
    const res = await fetch(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify({
        model: modelName,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${system}\nAnswer with one JSON object only, in this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema))}` },
          { role: "user", content: user },
        ],
      }),
    });
    if (!res.ok) throw new Error(`The model server answered ${res.status}. Nothing was drafted.`);
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = body.choices?.[0]?.message?.content ?? "";
    let json: unknown;
    try { json = JSON.parse(text); } catch { throw new Error("The model's answer was not readable JSON. Nothing was drafted. Try again."); }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new Error("The model's answer did not fit the expected shape. Nothing was drafted. Try again.");
    return parsed.data;
  };
  return llmModel(`openai-compatible:${modelName}`, !isLocalUrl(baseUrl), ask);
}
