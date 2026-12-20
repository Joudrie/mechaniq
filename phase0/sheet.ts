import path from "node:path";
import { buildRows, mergeMarks, readSheet, writeSheet } from "./grading.js";

const RESULTS = "phase0/results";
const file = path.join(RESULTS, "grading.csv");

const { rows: fresh, outdated } = await buildRows(RESULTS);
const { rows, reset } = mergeMarks(fresh, await readSheet(file));
if (outdated) console.log(`${outdated} answer(s) left out: they came from older AI instructions. Redo them with: npm run diagnose -- --redo`);
if (!rows.length) {
  console.log("No current results. Run: npm run diagnose");
  process.exit(0);
}
await writeSheet(file, rows);
const marked = rows.filter((r) => r.top1_correct && r.top3_correct).length;
console.log(`Wrote ${file}: ${rows.length} rows, ${marked} already marked.`);
if (reset) console.log(`${reset} row(s) had marks cleared because the AI's answer changed. Mark them again.`);
console.log("Mark top1_correct and top3_correct with y or n, then run: npm run report");
