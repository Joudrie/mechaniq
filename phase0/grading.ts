import fs from "node:fs/promises";
import path from "node:path";
import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import { INSTRUCTIONS } from "../src/diagnosis/diagnose.js";
import type { Variant } from "./cases.js";
import type { SavedResult } from "./run.js";

type Mark = "" | "y" | "n";

export type GradingRow = {
  case_id: string;
  variant: Variant;
  actual_fix: string;
  status: "ok" | "failed";
  confidence: string;
  cause_1: string;
  cause_2: string;
  cause_3: string;
  also_listed: string;
  cost_usd: string;
  seconds: string;
  top1_correct: Mark;
  top3_correct: Mark;
};

const COLUMNS: (keyof GradingRow)[] = [
  "case_id", "variant", "actual_fix", "status", "confidence", "cause_1", "cause_2", "cause_3", "also_listed",
  "cost_usd", "seconds", "top1_correct", "top3_correct",
];

const RESULT_FILE = /^(.+)\.(with-photos|no-photos)\.json$/;

/**
 * One row per answer. Each test car is one problem, so the first problem in the answer is the one graded;
 * anything else the AI added is shown in also_listed. Answers from older AI instructions are left out and counted.
 */
export async function buildRows(resultsDir: string): Promise<{ rows: GradingRow[]; outdated: number }> {
  const files = (await fs.readdir(resultsDir).catch(() => [] as string[])).filter((f) => RESULT_FILE.test(f));
  const rows: GradingRow[] = [];
  let outdated = 0;
  for (const file of files) {
    const saved = JSON.parse(await fs.readFile(path.join(resultsDir, file), "utf8")) as SavedResult;
    const { result } = saved;
    if (saved.instructions !== INSTRUCTIONS) {
      outdated++;
      continue;
    }
    const [first, ...others] = result.status === "ok" ? result.diagnosis.problems : [];
    const titles = first?.causes.map((c) => c.title) ?? [];
    rows.push({
      case_id: saved.caseId,
      variant: saved.variant,
      actual_fix: saved.actualFix,
      status: result.status,
      confidence: first?.confidence ?? "",
      cause_1: titles[0] ?? "",
      cause_2: titles[1] ?? "",
      cause_3: titles[2] ?? "",
      also_listed: others.map((p) => `${p.label}: ${p.causes.map((c) => c.title).join(", ")}`).join(" | "),
      cost_usd: result.costUsd.toFixed(2),
      seconds: result.seconds.toFixed(1),
      top1_correct: "",
      top3_correct: "",
    });
  }
  rows.sort((a, b) => a.case_id.localeCompare(b.case_id) || a.variant.localeCompare(b.variant));
  return { rows, outdated };
}

function normaliseMark(value: string | undefined): Mark {
  const v = (value ?? "").trim().toLowerCase();
  if (v === "y" || v === "yes") return "y";
  if (v === "n" || v === "no") return "n";
  return "";
}

const sameAnswer = (a: GradingRow, b: GradingRow) =>
  a.status === b.status && a.confidence === b.confidence && a.cause_1 === b.cause_1 && a.cause_2 === b.cause_2 && a.cause_3 === b.cause_3;

/**
 * Copies the y/n marks a person already entered onto freshly built rows, matched
 * by case and variant. A mark is dropped (and counted in `reset`) when the AI's
 * answer has changed since it was marked, so nobody's grade lands on a new answer.
 */
export function mergeMarks(fresh: GradingRow[], existing: GradingRow[]): { rows: GradingRow[]; reset: number } {
  const marks = new Map(existing.map((r) => [`${r.case_id}|${r.variant}`, r]));
  let reset = 0;
  const rows = fresh.map((row) => {
    const old = marks.get(`${row.case_id}|${row.variant}`);
    if (!old) return row;
    const top1 = normaliseMark(old.top1_correct);
    const top3 = normaliseMark(old.top3_correct);
    if (!sameAnswer(row, old)) {
      if (top1 || top3) reset++;
      return row;
    }
    return { ...row, top1_correct: top1, top3_correct: top3 };
  });
  return { rows, reset };
}

export async function readSheet(file: string): Promise<GradingRow[]> {
  let content: string;
  try {
    content = await fs.readFile(file, "utf8");
  } catch {
    return [];
  }
  return (parse(content, { columns: true, skip_empty_lines: true, bom: true }) as GradingRow[]).map((r) => ({
    ...r,
    top1_correct: normaliseMark(r.top1_correct),
    top3_correct: normaliseMark(r.top3_correct),
  }));
}

export async function writeSheet(file: string, rows: GradingRow[]): Promise<void> {
  await fs.writeFile(file, stringify(rows, { header: true, columns: COLUMNS }));
}
