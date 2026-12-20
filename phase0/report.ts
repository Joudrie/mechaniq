import { buildRows, readSheet } from "./grading.js";
import { scoreRows, type VariantScore } from "./score.js";

const rows = await readSheet("phase0/results/grading.csv");
if (!rows.length) {
  console.log("No grading sheet yet. Run: npm run diagnose, then npm run sheet");
  process.exit(0);
}

const { byVariant, verdict } = scoreRows(rows);
const pct = (v: number | null) => (v === null ? "-" : `${Math.round(v * 100)}%`);
const usd = (v: number | null) => (v === null ? "-" : `$${v.toFixed(2)}`);
const lines: [string, (s: VariantScore) => string][] = [
  ["Graded rows", (s) => `${s.graded} of ${s.total}`],
  ["Top cause right", (s) => pct(s.top1Rate)],
  ["Right cause in top 3", (s) => pct(s.top3Rate)],
  ["High-confidence misses", (s) => String(s.highConfidenceWrong)],
  ["Failed calls", (s) => String(s.failed)],
  ["Average cost", (s) => usd(s.avgCostUsd)],
  ["Average time", (s) => (s.avgSeconds === null ? "-" : `${s.avgSeconds.toFixed(1)}s`)],
  ["Monthly at 150/day", (s) => (s.projectedMonthlyUsd === null ? "-" : `$${Math.round(s.projectedMonthlyUsd)}`)],
];

const w = 24;
console.log(`${"".padEnd(w)}${"With photos".padEnd(14)}Text only`);
for (const [label, value] of lines) {
  console.log(`${label.padEnd(w)}${value(byVariant["with-photos"]).padEnd(14)}${value(byVariant["no-photos"])}`);
}
console.log(`\n${verdict}`);

const { rows: current, outdated } = await buildRows("phase0/results");
const key = (r: { case_id: string; variant: string }) => `${r.case_id}|${r.variant}`;
const live = new Set(current.map(key));
if (outdated || rows.some((r) => !live.has(key(r)))) {
  console.log("\nDon't use this score yet: some answers came from older AI instructions than the app uses now.");
  console.log("Run: npm run diagnose -- --redo, then npm run sheet, then mark the new rows.");
}
