import { expect, test } from "vitest";
import { costUsd } from "../../src/diagnosis/cost.js";

test("cost math", () => {
  expect(
    costUsd({ input_tokens: 10_000, output_tokens: 2_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 0 }),
  ).toBeCloseTo(0.04 + 0.04 + 0.2, 6);
});

test("cache writes cost $5 per million", () => {
  expect(costUsd({ input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000 })).toBeCloseTo(5, 6);
});

test("missing cache fields count as zero", () => {
  expect(costUsd({ input_tokens: 1_000_000, output_tokens: 0, cache_read_input_tokens: null })).toBeCloseTo(4, 6);
});
