import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { costUsd } from "./cost.js";
import { buildUserContent, SYSTEM_PROMPT } from "./prompt.js";
import { DiagnosisSchema, type Diagnosis, type DiagnosisInput } from "./schema.js";

export const MODEL = "claude-opus-5-5";

/**
 * `failed`: the AI answered but the answer is unusable (refusal, cut off, invalid) — counts as wrong.
 * `error`: the call itself didn't happen (auth, network, rate limit) — says nothing about accuracy.
 */
export type DiagnosisResult =
  | { status: "ok"; diagnosis: Diagnosis; costUsd: number; seconds: number }
  | { status: "failed"; reason: string; costUsd: number; seconds: number }
  | { status: "error"; reason: string; costUsd: 0; seconds: number };

const MAX_CAUSES = 3;
const format = zodOutputFormat(DiagnosisSchema);

/**
 * One diagnosis call. Never throws: refusals, truncated or invalid answers come
 * back as `failed` with what the call cost; a call that never happened is `error`.
 */
export async function diagnose(input: DiagnosisInput, client: Anthropic): Promise<DiagnosisResult> {
  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "high", format },
      messages: [{ role: "user", content: buildUserContent(input) }],
    });
  } catch (error) {
    return { status: "error", reason: `API error: ${(error as Error).message}`, costUsd: 0, seconds: seconds() };
  }

  const cost = costUsd(response.usage);
  if (response.stop_reason !== "end_turn") {
    return { status: "failed", reason: `stopped early: ${response.stop_reason}`, costUsd: cost, seconds: seconds() };
  }

  const text = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  try {
    const diagnosis = format.parse(text);
    return {
      status: "ok",
      diagnosis: { ...diagnosis, causes: diagnosis.causes.slice(0, MAX_CAUSES) },
      costUsd: cost,
      seconds: seconds(),
    };
  } catch (error) {
    return { status: "failed", reason: (error as Error).message, costUsd: cost, seconds: seconds() };
  }
}
