import { describe, expect, test } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { buildUserContent, SYSTEM_PROMPT } from "../../src/diagnosis/prompt.js";
import { DiagnosisSchema, type DiagnosisInput } from "../../src/diagnosis/schema.js";

const img = { mediaType: "image/jpeg" as const, data: "AAAA" };
const base: DiagnosisInput = {
  vehicle: { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" },
  mileage: 142300,
  symptom: "grinding when braking",
  codes: ["C1241"],
  recalls: [],
  photos: [],
};

function lastText(content: Anthropic.ContentBlockParam[]): string {
  const last = content[content.length - 1];
  if (last.type !== "text") throw new Error("last block is not text");
  return last.text;
}

describe("buildUserContent", () => {
  test("photos come first, then one text block", () => {
    expect(buildUserContent({ ...base, photos: [img, img] }).map((b) => b.type)).toEqual(["image", "image", "text"]);
  });

  test("images are sent as base64 JPEG", () => {
    const [first] = buildUserContent({ ...base, photos: [img] });
    expect(first).toEqual({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } });
  });

  test("text names car, engine, mileage, symptom and codes", () => {
    const text = lastText(buildUserContent(base));
    for (const s of ["2010 TOYOTA Yaris", "1.5L 4-cyl", "142300", "grinding when braking", "C1241"]) {
      expect(text).toContain(s);
    }
  });

  test("unknown engine, mileage and codes are stated, not left blank", () => {
    const text = lastText(buildUserContent({ ...base, vehicle: { ...base.vehicle, engine: null }, mileage: null, codes: [] }));
    expect(text).toMatch(/engine: unknown/i);
    expect(text).toMatch(/mileage: unknown/i);
    expect(text).toMatch(/codes: none/i);
  });

  test("recalls are listed with campaign numbers", () => {
    const text = lastText(buildUserContent({ ...base, recalls: [{ campaign: "10V017000", component: "BRAKES", summary: "s" }] }));
    expect(text).toContain("10V017000");
  });

  test("says when there are no photos", () => {
    expect(lastText(buildUserContent(base))).toMatch(/no photos/i);
  });

  test("mentions the hand-drawn circle when there are photos", () => {
    expect(lastText(buildUserContent({ ...base, photos: [img] }))).toMatch(/circle/i);
  });
});

describe("SYSTEM_PROMPT", () => {
  test("is stable text (cacheable): no dates", () => expect(SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/));
  test("forbids writing URLs", () => expect(SYSTEM_PROMPT).toMatch(/never write (any )?(urls|links)/i));
  test("asks for low confidence and a follow-up when unsure", () => {
    expect(SYSTEM_PROMPT).toMatch(/low/);
    expect(SYSTEM_PROMPT).toMatch(/followUp/);
  });
});

describe("DiagnosisSchema", () => {
  const valid = {
    partsInPhoto: [],
    causes: [{ title: "Worn pads", reason: "Grinding", quickCheck: "Measure pad", source: "ai_reasoning", recallCampaign: null, videoQuery: "front brake pads" }],
    confidence: "medium",
    followUp: null,
  };
  test("accepts a well-formed diagnosis", () => expect(DiagnosisSchema.safeParse(valid).success).toBe(true));
  test("rejects zero causes", () => expect(DiagnosisSchema.safeParse({ ...valid, causes: [] }).success).toBe(false));
  test("rejects an unknown confidence", () => expect(DiagnosisSchema.safeParse({ ...valid, confidence: "sure" }).success).toBe(false));
});
