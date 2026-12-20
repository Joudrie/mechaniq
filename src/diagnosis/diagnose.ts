import { createHash } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { BETA, buildRequest, costUsd, readAnswer } from "../../site/diagnosis.js";
import { toJob, type Diagnosis, type DiagnosisInput } from "./schema.js";

/**
 * `failed`: the AI answered but the answer is unusable (refusal, cut off, invalid) — counts as wrong.
 * `error`: the call itself didn't happen (auth, network, rate limit) — says nothing about accuracy.
 */
export type DiagnosisResult =
  | { status: "ok"; diagnosis: Diagnosis; costUsd: number; seconds: number }
  | { status: "failed"; reason: string; costUsd: number; seconds: number }
  | { status: "error"; reason: string; costUsd: 0; seconds: number };

/** Exactly what the phone app would send for this job (site/diagnosis.js builds it for both). */
export function requestFor(input: DiagnosisInput) {
  const { job, nhtsa } = toJob(input);
  return buildRequest(job, nhtsa, input.photos.map((p) => p.data));
}

/** Changes whenever the AI would be asked differently, so an old score can't pass for the current app's. */
export const INSTRUCTIONS = createHash("sha256")
  .update(
    JSON.stringify(
      requestFor({
        vehicle: { year: 2010, make: "Toyota", model: "Yaris", engine: "1.5L 4-cyl" },
        vin: "JTDBT923X71012345",
        mileage: 142300,
        tapped: [{ area: "brakes", symptoms: ["Grinding"] }],
        when: ["When braking"],
        where: ["Front left"],
        symptom: "Grinding",
        codes: ["C1241"],
        recalls: [{ campaign: "10V999000", component: "BRAKES", summary: "s" }],
        complaints: { car: "2010 Toyota Yaris", list: [{ comp: "SERVICE BRAKES", text: "t", date: "01/01/2012" }] },
        photos: [{ mediaType: "image/jpeg", data: "AAAA" }],
      }),
    ),
  )
  .digest("hex")
  .slice(0, 12);

/**
 * One diagnosis call. Never throws: refusals, truncated or invalid answers come
 * back as `failed` with what the call cost; a call that never happened is `error`.
 */
export async function diagnose(input: DiagnosisInput, client: Anthropic): Promise<DiagnosisResult> {
  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;

  let response: Anthropic.Message;
  try {
    const request = requestFor(input) as unknown as Anthropic.MessageCreateParamsNonStreaming;
    response = await client.messages.create(request, { headers: { "anthropic-beta": BETA } });
  } catch (error) {
    return { status: "error", reason: `API error: ${(error as Error).message}`, costUsd: 0, seconds: seconds() };
  }

  const cost = costUsd(response.usage);
  const { dx, bad } = readAnswer(response);
  return dx
    ? { status: "ok", diagnosis: dx, costUsd: cost, seconds: seconds() }
    : { status: "failed", reason: bad, costUsd: cost, seconds: seconds() };
}
