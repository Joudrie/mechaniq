import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildRows, mergeMarks, readSheet, writeSheet, type GradingRow } from "../../phase0/grading.js";
import type { SavedResult } from "../../phase0/run.js";

let dir: string;
beforeEach(async () => { dir = await fs.mkdtemp(path.join(os.tmpdir(), "grading-")); });
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const cause = (title: string) => ({ title, reason: "r", quickCheck: "c", source: "ai_reasoning" as const, recallCampaign: null, videoQuery: "q" });

async function save(r: SavedResult) {
  await fs.writeFile(path.join(dir, `${r.caseId}.${r.variant}.json`), JSON.stringify(r));
}

function blank(caseId: string, variant: GradingRow["variant"]): GradingRow {
  return {
    case_id: caseId, variant, actual_fix: "f", status: "ok", confidence: "medium",
    cause_1: "a", cause_2: "", cause_3: "", cost_usd: "0.10", seconds: "1.0", top1_correct: "", top3_correct: "",
  };
}

test("builds rows from saved results, sorted by case then variant", async () => {
  await save({
    caseId: "case-02", variant: "with-photos", actualFix: "Pads worn",
    result: { status: "ok", diagnosis: { partsInPhoto: [], causes: [cause("Pads"), cause("Rotor")], confidence: "high", followUp: null }, costUsd: 0.2345, seconds: 12.34 },
  });
  await save({ caseId: "case-01", variant: "no-photos", actualFix: "Battery", result: { status: "failed", reason: "refusal", costUsd: 0.01, seconds: 2 } });
  await save({ caseId: "case-02", variant: "no-photos", actualFix: "Pads worn", result: { status: "failed", reason: "x", costUsd: 0, seconds: 0 } });
  await fs.writeFile(path.join(dir, "grading.csv"), "ignored");

  const rows = await buildRows(dir);
  expect(rows.map((r) => `${r.case_id}.${r.variant}`)).toEqual(["case-01.no-photos", "case-02.no-photos", "case-02.with-photos"]);
  expect(rows[2]).toEqual({
    case_id: "case-02", variant: "with-photos", actual_fix: "Pads worn", status: "ok", confidence: "high",
    cause_1: "Pads", cause_2: "Rotor", cause_3: "", cost_usd: "0.23", seconds: "12.3", top1_correct: "", top3_correct: "",
  });
});

test("failed result has empty causes and status failed", async () => {
  await save({ caseId: "case-01", variant: "no-photos", actualFix: "Battery", result: { status: "failed", reason: "refusal", costUsd: 0.01, seconds: 2 } });
  expect((await buildRows(dir))[0]).toMatchObject({ status: "failed", confidence: "", cause_1: "", cause_2: "", cause_3: "" });
});

test("regenerating keeps marks already entered", () => {
  const { rows: merged } = mergeMarks([blank("case-01", "with-photos"), blank("case-02", "with-photos")], [
    { ...blank("case-01", "with-photos"), top1_correct: "y", top3_correct: "y" },
  ]);
  expect(merged[0]).toMatchObject({ top1_correct: "y", top3_correct: "y" });
  expect(merged[1]).toMatchObject({ top1_correct: "", top3_correct: "" });
});

test("marks are matched by case and variant, not position", () => {
  const { rows: merged } = mergeMarks([blank("case-01", "no-photos"), blank("case-01", "with-photos")], [
    { ...blank("case-01", "with-photos"), top1_correct: "n", top3_correct: "y" },
  ]);
  expect(merged[0].top1_correct).toBe("");
  expect(merged[1]).toMatchObject({ top1_correct: "n", top3_correct: "y" });
});

test("marks typed as Y, yes or N are normalised", () => {
  const { rows: merged } = mergeMarks([blank("case-01", "with-photos")], [{ ...blank("case-01", "with-photos"), top1_correct: " Yes" as never, top3_correct: "N" as never }]);
  expect(merged[0]).toMatchObject({ top1_correct: "y", top3_correct: "n" });
});

test("sheet round-trips through CSV, including commas and quotes", async () => {
  const file = path.join(dir, "grading.csv");
  const rows = [{ ...blank("case-01", "with-photos"), actual_fix: 'Replaced pads, rotors and the "clip"', top1_correct: "y" as const }];
  await writeSheet(file, rows);
  expect(await readSheet(file)).toEqual(rows);
});

test("reading a sheet that doesn't exist gives no rows", async () => {
  expect(await readSheet(path.join(dir, "missing.csv"))).toEqual([]);
});

test("a results folder that doesn't exist gives no rows", async () => {
  expect(await buildRows(path.join(dir, "nope"))).toEqual([]);
});

test("marks are dropped when the AI's answer changed, and counted", () => {
  const old = { ...blank("case-01", "with-photos"), cause_1: "Worn pads", top1_correct: "y" as const, top3_correct: "y" as const };
  const fresh = { ...blank("case-01", "with-photos"), cause_1: "Bad alternator" };
  const { rows, reset } = mergeMarks([fresh], [old]);
  expect(rows[0]).toMatchObject({ top1_correct: "", top3_correct: "" });
  expect(reset).toBe(1);
});

test("marks are kept when the answer is unchanged", () => {
  const old = { ...blank("case-01", "with-photos"), top1_correct: "y" as const, top3_correct: "y" as const };
  expect(mergeMarks([blank("case-01", "with-photos")], [old]).reset).toBe(0);
});

test("a sheet saved by Excel with a byte-order mark keeps its marks", async () => {
  const file = path.join(dir, "grading.csv");
  await writeSheet(file, [{ ...blank("case-01", "with-photos"), top1_correct: "y", top3_correct: "n" }]);
  await fs.writeFile(file, "\uFEFF" + (await fs.readFile(file, "utf8")));
  expect((await readSheet(file))[0]).toMatchObject({ case_id: "case-01", top1_correct: "y", top3_correct: "n" });
});
