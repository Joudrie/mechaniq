import { describe, expect, test, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { BETA, costUsd, SCHEMA, SYSTEM } from "../../site/diagnosis.js";
import { diagnose, requestFor } from "../../src/diagnosis/diagnose.js";
import type { DiagnosisInput } from "../../src/diagnosis/schema.js";

const base: DiagnosisInput = {
  vehicle: { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" },
  vin: null,
  mileage: 142300,
  tapped: [],
  when: [],
  where: [],
  symptom: "grinding when braking",
  codes: ["c1241"],
  recalls: [],
  complaints: null,
  photos: [],
};
const img = { mediaType: "image/jpeg" as const, data: "AAAA" };
const cause = (title: string) => ({ title, reason: "r", quickCheck: "c", videoQuery: "q", diagramQuery: "d", parts: [{ name: "Pads", qty: 1, priceLow: 30, priceHigh: 60 }], laborHours: 1.5 });
const answer = (...titles: string[]) => ({ partsInPhoto: [], problems: [{ problem: "Grinding", causes: titles.map(cause), why: "w", confidence: "medium", followUp: null }], vinNote: null });
const usage = { input_tokens: 3000, output_tokens: 1500, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const textOf = (input: DiagnosisInput) => (requestFor(input).messages[0]!.content.at(-1) as { text: string }).text;

function fakeClient(response: { stop_reason: string; text?: string } | Error) {
  const create = vi.fn(async (..._args: unknown[]) => {
    if (response instanceof Error) throw response;
    return { stop_reason: response.stop_reason, usage, content: response.text === undefined ? [] : [{ type: "text", text: response.text }] };
  });
  return { client: { messages: { create } } as unknown as Anthropic, create };
}

describe("the request", () => {
  test("sends the model, effort, token limit, instructions, schema and beta header", async () => {
    const { client, create } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(answer("Worn pads")) });
    await diagnose(base, client);
    expect(create.mock.calls[0]).toEqual([requestFor(base), { headers: { "anthropic-beta": BETA } }]);
    expect(requestFor(base)).toMatchObject({ model: "claude-opus-5-5", max_tokens: 16000, system: SYSTEM, output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } } });
  });

  test("photos come first as base64 JPEG, then one text block", () => {
    const content = requestFor({ ...base, photos: [img, img] }).messages[0]!.content;
    expect(content.map((b) => b.type)).toEqual(["image", "image", "text"]);
    expect(content[0]).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } });
  });

  test("names the car the app's way, with engine, mileage, words and codes", () => {
    for (const s of ["2010 Toyota Yaris, 1.5L 4-cyl", "142300", "grinding when braking", "C1241"]) expect(textOf(base)).toContain(s);
  });

  test("says what is missing instead of leaving it blank", () => {
    const text = textOf({ ...base, vehicle: { ...base.vehicle, engine: null }, mileage: null, codes: [] });
    for (const s of ["VIN: not given", "Mileage: unknown", "Scanner codes: none", "None tapped", "complaints to NHTSA: not available", "No photos"]) expect(text).toContain(s);
  });

  test("never says there are no recalls when NHTSA couldn't be reached", () => {
    expect(textOf({ ...base, recalls: null })).toMatch(/Open recalls .*not available/);
    expect(textOf({ ...base, recalls: [] })).toMatch(/Open recalls .*none found/);
  });

  test("lists recalls, and the owner complaints that match what was tapped", () => {
    const text = textOf({
      ...base,
      tapped: [{ area: "brakes", symptoms: ["Grinding"] }],
      recalls: [{ campaign: "10V017000", component: "BRAKES", summary: "s" }],
      complaints: { car: "2010 Toyota Yaris", list: [{ comp: "SERVICE BRAKES", text: "Pads wore out early", date: "" }, { comp: "AIR BAGS", text: "Light stays on", date: "" }] },
    });
    expect(text).toContain("10V017000 BRAKES");
    expect(text).toContain("1. Brakes. Symptoms tapped: Grinding");
    expect(text).toContain("Pads wore out early");
    expect(text).not.toContain("Light stays on");
  });
});

describe("the instructions", () => {
  test("hold no dates, so they can be cached", () => expect(SYSTEM).not.toMatch(/\d{4}-\d{2}-\d{2}/));
  test("forbid links", () => expect(SYSTEM).toMatch(/never write (any )?(urls|links)/i));
  test("ask for low confidence and a follow-up when unsure", () => expect(SYSTEM).toMatch(/use "low" and say in followUp/));
});

describe("the answer", () => {
  test("ok result carries the diagnosis, cost and time", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(answer("Worn pads")) });
    const r = await diagnose(base, client);
    expect(r).toMatchObject({ status: "ok", costUsd: costUsd(usage), diagnosis: { problems: [{ label: "Grinding", confidence: "medium", causes: [{ title: "Worn pads", parts: [{ low: 30, high: 60 }] }] }] } });
    expect(r.seconds).toBeGreaterThanOrEqual(0);
  });

  test("keeps at most 3 causes", async () => {
    const { client } = fakeClient({ stop_reason: "end_turn", text: JSON.stringify(answer("a", "b", "c", "d")) });
    const r = await diagnose(base, client);
    expect(r.status === "ok" && r.diagnosis.problems[0]!.causes.map((c) => c.title)).toEqual(["a", "b", "c"]);
  });

  test.each([
    ["a refusal", { stop_reason: "refusal" }, /refusal/],
    ["an answer cut off", { stop_reason: "max_tokens", text: '{"partsIn' }, /max_tokens/],
    ["text that isn't JSON", { stop_reason: "end_turn", text: "not json" }, /garbled/],
    ["an answer with no causes", { stop_reason: "end_turn", text: JSON.stringify(answer()) }, /garbled/],
  ])("%s counts as failed, and its cost still counts", async (_name, response, reason) => {
    expect(await diagnose(base, fakeClient(response).client)).toMatchObject({ status: "failed", reason: expect.stringMatching(reason), costUsd: costUsd(usage) });
  });

  test("API error → error (the call never happened), not a wrong answer", async () => {
    const { client } = fakeClient(new Error("boom"));
    expect(await diagnose(base, client)).toMatchObject({ status: "error", reason: expect.stringContaining("boom"), costUsd: 0 });
  });
});

describe("cost", () => {
  test("adds up input, output and cache", () => {
    expect(costUsd({ input_tokens: 10_000, output_tokens: 2_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 0 })).toBeCloseTo(0.28, 6);
    expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 })).toBeCloseTo(5, 6);
    expect(costUsd({ input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: null })).toBeCloseTo(4, 6);
  });
});
