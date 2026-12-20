import { expect, test } from "vitest";
import type { GradingRow } from "../../phase0/grading.js";
import { scoreRows } from "../../phase0/score.js";
import type { Variant } from "../../phase0/cases.js";

type Mark = "" | "y" | "n";

function row(i: number, variant: Variant, confidence: string, top1: Mark, top3: Mark, extra: Partial<GradingRow> = {}): GradingRow {
  return {
    case_id: `case-${String(i).padStart(2, "0")}`,
    variant,
    actual_fix: "fix",
    status: "ok",
    confidence,
    cause_1: "a",
    cause_2: "",
    cause_3: "", also_listed: "",
    cost_usd: "0.20",
    seconds: "10.0",
    top1_correct: top1,
    top3_correct: top3,
    ...extra,
  };
}
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

test("passes at exactly 80% top-3 and no high-confidence misses", () => {
  const rows = [...times(8, (i) => row(i, "with-photos", "medium", "y", "y")), ...times(2, (i) => row(i + 8, "with-photos", "low", "n", "n"))];
  const s = scoreRows(rows);
  expect(s.byVariant["with-photos"].top3Rate).toBe(0.8);
  expect(s.byVariant["with-photos"].top1Rate).toBe(0.8);
  expect(s.pass).toBe(true);
  expect(s.verdict).toMatch(/^PASS/);
});

test("fails below 80% top-3", () => {
  const rows = [...times(7, (i) => row(i, "with-photos", "medium", "y", "y")), ...times(3, (i) => row(i + 7, "with-photos", "low", "n", "n"))];
  expect(scoreRows(rows).pass).toBe(false);
});

test("one high-confidence miss fails even at 90%", () => {
  const rows = [...times(9, (i) => row(i, "with-photos", "medium", "y", "y")), row(9, "with-photos", "high", "n", "y")];
  const s = scoreRows(rows);
  expect(s.byVariant["with-photos"].highConfidenceWrong).toBe(1);
  expect(s.pass).toBe(false);
  expect(s.verdict).toMatch(/^FAIL.*high-confidence/);
});

test("failed results count as wrong even when unmarked", () => {
  const rows = [
    ...times(8, (i) => row(i, "with-photos", "medium", "y", "y")),
    ...times(2, (i) => row(i + 8, "with-photos", "", "", "", { status: "failed", cause_1: "" })),
  ];
  const v = scoreRows(rows).byVariant["with-photos"];
  expect(v).toMatchObject({ graded: 10, top3Rate: 0.8, failed: 2 });
});

test("unmarked ok rows are not graded", () => {
  const rows = [...times(5, (i) => row(i, "with-photos", "medium", "y", "y")), ...times(5, (i) => row(i + 5, "with-photos", "medium", "", ""))];
  expect(scoreRows(rows).byVariant["with-photos"].graded).toBe(5);
});

test("a half-marked row is not graded", () => {
  expect(scoreRows([row(1, "with-photos", "medium", "y", "")]).byVariant["with-photos"].graded).toBe(0);
});

test("nothing graded → no pass", () => {
  const s = scoreRows([row(1, "with-photos", "medium", "", "")]);
  expect(s.pass).toBe(false);
  expect(s.verdict).toMatch(/nothing graded/i);
});

test("pass is judged on with-photos only", () => {
  const rows = [...times(10, (i) => row(i, "with-photos", "medium", "y", "y")), ...times(10, (i) => row(i, "no-photos", "high", "n", "n"))];
  const s = scoreRows(rows);
  expect(s.pass).toBe(true);
  expect(s.byVariant["no-photos"].highConfidenceWrong).toBe(10);
});

test("averages and monthly projection", () => {
  const rows = [row(1, "with-photos", "medium", "", "", { cost_usd: "0.20", seconds: "10" }), row(2, "with-photos", "medium", "", "", { cost_usd: "0.40", seconds: "20" })];
  const v = scoreRows(rows).byVariant["with-photos"];
  expect(v.avgCostUsd).toBeCloseTo(0.3, 6);
  expect(v.avgSeconds).toBeCloseTo(15, 6);
  expect(v.projectedMonthlyUsd).toBeCloseTo(990, 6);
});

test("a variant with no rows has null stats", () => {
  expect(scoreRows([]).byVariant["no-photos"]).toEqual({
    total: 0, graded: 0, top1Rate: null, top3Rate: null, highConfidenceWrong: 0, failed: 0,
    avgCostUsd: null, avgSeconds: null, projectedMonthlyUsd: null,
  });
});

test("no PASS while with-photos rows are still unmarked", () => {
  const rows = [row(1, "with-photos", "medium", "y", "y"), ...times(19, (i) => row(i + 2, "with-photos", "medium", "", ""))];
  const s = scoreRows(rows);
  expect(s.byVariant["with-photos"]).toMatchObject({ total: 20, graded: 1 });
  expect(s.pass).toBe(false);
  expect(s.verdict).toMatch(/^INCOMPLETE.*1 of 20/);
});
