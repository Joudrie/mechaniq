import type { Variant } from "./cases.js";
import type { GradingRow } from "./grading.js";

export type VariantScore = {
  total: number;
  graded: number;
  top1Rate: number | null;
  top3Rate: number | null;
  highConfidenceWrong: number;
  failed: number;
  avgCostUsd: number | null;
  avgSeconds: number | null;
  projectedMonthlyUsd: number | null;
};

export type Scores = { byVariant: Record<Variant, VariantScore>; pass: boolean; verdict: string };

/** Spec §14.1 pass bar and §10 volume assumption. */
const PASS_TOP3 = 0.8;
const DIAGNOSES_PER_MONTH = 150 * 22;

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

function scoreVariant(rows: GradingRow[]): VariantScore {
  // A failed call counts as wrong; an ok row counts once both marks are filled in.
  const graded = rows.filter((r) => r.status === "failed" || (r.top1_correct && r.top3_correct));
  const hits = (key: "top1_correct" | "top3_correct") => graded.filter((r) => r.status === "ok" && r[key] === "y").length;
  const rate = (n: number) => (graded.length ? n / graded.length : null);
  const avgCostUsd = average(rows.map((r) => Number(r.cost_usd)).filter(Number.isFinite));

  return {
    total: rows.length,
    graded: graded.length,
    top1Rate: rate(hits("top1_correct")),
    top3Rate: rate(hits("top3_correct")),
    highConfidenceWrong: rows.filter((r) => r.status === "ok" && r.confidence === "high" && r.top1_correct === "n").length,
    failed: rows.filter((r) => r.status === "failed").length,
    avgCostUsd,
    avgSeconds: average(rows.map((r) => Number(r.seconds)).filter(Number.isFinite)),
    projectedMonthlyUsd: avgCostUsd === null ? null : avgCostUsd * DIAGNOSES_PER_MONTH,
  };
}

export function scoreRows(rows: GradingRow[]): Scores {
  const byVariant = {
    "with-photos": scoreVariant(rows.filter((r) => r.variant === "with-photos")),
    "no-photos": scoreVariant(rows.filter((r) => r.variant === "no-photos")),
  };
  const judged = byVariant["with-photos"];

  if (judged.graded === 0) {
    return { byVariant, pass: false, verdict: "Nothing graded yet: fill in top1_correct and top3_correct (y/n) in grading.csv." };
  }

  const top3Hits = Math.round((judged.top3Rate ?? 0) * judged.graded);
  const top3Ok = top3Hits >= PASS_TOP3 * judged.graded - 1e-9;
  const pct = Math.round((judged.top3Rate ?? 0) * 100);
  const summary = `right cause in top 3 for ${pct}% (${top3Hits}/${judged.graded})`;

  if (judged.highConfidenceWrong > 0) {
    const n = judged.highConfidenceWrong;
    return { byVariant, pass: false, verdict: `FAIL: ${n} high-confidence miss${n === 1 ? "" : "es"}; ${summary}` };
  }
  if (judged.graded < judged.total) {
    return {
      byVariant,
      pass: false,
      verdict: `INCOMPLETE: ${judged.graded} of ${judged.total} rows with photos graded so far (${summary}). Mark the rest before deciding.`,
    };
  }
  if (!top3Ok) return { byVariant, pass: false, verdict: `FAIL: ${summary}, below the 80% bar` };
  return { byVariant, pass: true, verdict: `PASS: ${summary}, no high-confidence misses` };
}
