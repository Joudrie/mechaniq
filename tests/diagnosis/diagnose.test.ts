import { describe, expect, test, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { costUsd } from "../../src/diagnosis/cost.js";
import { diagnose, MODEL } from "../../src/diagnosis/diagnose.js";
import { SYSTEM_PROMPT } from "../../src/diagnosis/prompt.js";
import type { DiagnosisInput } from "../../src/diagnosis/schema.js";

const base: DiagnosisInput = {
  vehicle: { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" },
  mileage: 142300,
  symptom: "grinding when braking",
  codes: [],
  recalls: [],
  photos: [],
};
const cause = (title: string) => ({
  title, reason: "r", quickCheck: "c", source: "ai_reasoning", recallCampaign: null, videoQuery: "q",
});
const sample = { partsInPhoto: [], causes: [cause("Worn pads")], confidence: "medium", followUp: null };
const usage = { input_tokens: 3000, output_tokens: 1500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

function fakeClient(response: { stop_reason: string; text?: string; usage?: typeof usage } | Error) {
  const create = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return {
      stop_reason: response.stop_reason,
      usage: response.usage ?? usage,
      content: response.text === undefined ? [] : [{ type: "text", text: response.text }],
    };
  });
  return { client: { messages: { create } } as unknown as Anthropic, create };
}

describe("diagnose", () => {
  test("sends the model, effort, token limit, system prompt and schema", async () => {
    const { client, create } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(sample) });
    await diagnose(base, client);
    const req = (create.mock.calls[0] as unknown[])[0] as Record<string, any>;
    expect(req.model).toBe("claude-opus-5-5");
    expect(MODEL).toBe("claude-opus-5-5");
    expect(req.max_tokens).toBe(16000);
    expect(req.output_config.effort).toBe("high");
    expect(req.output_config.format.type).toBe("json_schema");
    expect(req.system).toBe(SYSTEM_PROMPT);
    expect(req.messages[0].role).toBe("user");
  });

  test("ok result carries the diagnosis, cost and time", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(sample) });
    const r = await diagnose(base, client);
    expect(r).toMatchObject({ status: "ok", diagnosis: sample, costUsd: costUsd(usage) });
    expect(r.seconds).toBeGreaterThanOrEqual(0);
  });

  test("keeps at most 3 causes", async () => {
    const four = { ...sample, causes: ["a", "b", "c", "d"].map(cause) };
    const { client } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(four) });
    const r = await diagnose(base, client);
    expect(r.status === "ok" && r.diagnosis.causes.map((c) => c.title)).toEqual(["a", "b", "c"]);
  });

  test("refusal → failed, not thrown, cost still counted", async () => {
    const { client } = fakeClient({ stop_reason: "refusal" });
    expect(await diagnose(base, client)).toMatchObject({ status: "failed", reason: expect.stringMatching(/refus/i), costUsd: costUsd(usage) });
  });

  test("unparseable → failed", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", text: "not json" });
    expect(await diagnose(base, client)).toMatchObject({ status: "failed", costUsd: costUsd(usage) });
  });

  test("valid JSON that breaks the schema → failed", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify({ ...sample, causes: [] }) });
    expect(await diagnose(base, client)).toMatchObject({ status: "failed" });
  });

  test("max_tokens → failed", async () => {
    const { client } = fakeClient({ stop_reason: "max_tokens", text: '{"partsIn' });
    expect(await diagnose(base, client)).toMatchObject({ status: "failed", reason: expect.stringMatching(/max_tokens/) });
  });

  test("API error → error (the call never happened), not a wrong answer", async () => {
    const { client } = fakeClient(new Error("boom"));
    expect(await diagnose(base, client)).toMatchObject({ status: "error", reason: expect.stringContaining("boom"), costUsd: 0 });
  });
});
