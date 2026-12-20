import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { fetchComplaints } from "../site/diagnosis.js";
import { diagnose, INSTRUCTIONS, type DiagnosisResult } from "../src/diagnosis/diagnose.js";
import type { DiagnosisInput } from "../src/diagnosis/schema.js";
import { prepareImage } from "../src/images/prepare.js";
import { fetchRecalls } from "../src/vehicle/recalls.js";
import { decodeVin } from "../src/vehicle/vin.js";
import { listCases, loadCase, toDiagnosisInput, type CaseDeps, type Variant } from "./cases.js";

/** Only answered calls are saved; API errors never reach disk. */
export type SavedResult = {
  caseId: string;
  variant: Variant;
  actualFix: string;
  /** Which AI instructions produced it. Missing on results saved before they were recorded. */
  instructions?: string;
  result: Exclude<DiagnosisResult, { status: "error" }>;
};

export type RunSummary = {
  ok: number;
  failed: number;
  alreadyDone: number;
  /** Saved results the app no longer matches. They cost money to redo, so that takes --redo. */
  outdated: string[];
  skipped: string[];
  stoppedBy: string | null;
};

export type RunDeps = CaseDeps & {
  diagnose: (input: DiagnosisInput) => Promise<DiagnosisResult>;
  log: (line: string) => void;
};

async function savedResult(file: string): Promise<"none" | "current" | "outdated"> {
  let raw: string;
  try {
    raw = await fs.readFile(file, "utf8");
  } catch {
    return "none";
  }
  try {
    return (JSON.parse(raw) as SavedResult).instructions === INSTRUCTIONS ? "current" : "outdated";
  } catch {
    return "outdated";
  }
}

/**
 * Diagnoses every case, with and without photos, one call at a time. Cases that
 * already have a result are skipped unless `force`, or `redo` when the AI
 * instructions have changed since; a broken case is logged and
 * skipped. An API error isn't saved and stops the batch, so a re-run resumes there.
 */
export async function runAll(root: string, resultsDir: string, opts: { force: boolean; redo?: boolean }, deps: RunDeps): Promise<RunSummary> {
  await fs.mkdir(resultsDir, { recursive: true });
  const summary: RunSummary = { ok: 0, failed: 0, alreadyDone: 0, outdated: [], skipped: [], stoppedBy: null };
  const skip = (line: string) => {
    summary.skipped.push(line);
    deps.log(line);
  };

  for (const dir of await listCases(root)) {
    let testCase;
    try {
      testCase = await loadCase(dir);
    } catch (error) {
      skip(`skipped: ${(error as Error).message}`);
      continue;
    }

    const variants: Variant[] = testCase.photoFiles.length ? ["with-photos", "no-photos"] : ["no-photos"];
    for (const variant of variants) {
      const file = path.join(resultsDir, `${testCase.id}.${variant}.json`);
      const saved = opts.force ? "none" : await savedResult(file);
      if (saved === "current") {
        summary.alreadyDone++;
        continue;
      }
      if (saved === "outdated" && !opts.redo) {
        summary.outdated.push(`${testCase.id} ${variant}`);
        continue;
      }

      let input: DiagnosisInput;
      try {
        input = await toDiagnosisInput(testCase, variant, deps);
      } catch (error) {
        skip(`${testCase.id} ${variant} skipped: ${(error as Error).message}`);
        continue;
      }

      const result = await deps.diagnose(input);
      if (result.status === "error") {
        summary.stoppedBy = `${testCase.id} ${variant}: ${result.reason}`;
        deps.log(`Stopped at ${summary.stoppedBy}. Nothing was saved for it; fix the problem and run again.`);
        return summary;
      }
      summary[result.status]++;
      const record: SavedResult = { caseId: testCase.id, variant, actualFix: testCase.actualFix, instructions: INSTRUCTIONS, result };
      await fs.writeFile(file, JSON.stringify(record, null, 2));
      const outcome = result.status === "ok" ? "ok" : `failed: ${result.reason}`;
      deps.log(`${testCase.id} ${variant} ${outcome} $${result.costUsd.toFixed(2)} ${result.seconds.toFixed(1)}s`);
    }
  }
  return summary;
}

async function main() {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith("--")) ?? "phase0/cases";
  const client = new Anthropic();
  const summary = await runAll(root, "phase0/results", { force: args.includes("--force"), redo: args.includes("--redo") }, {
    decodeVin,
    fetchRecalls,
    fetchComplaints,
    prepareImage,
    diagnose: (input) => diagnose(input, client),
    log: (line) => console.log(line),
  });
  console.log(
    `\nDone: ${summary.ok} answered, ${summary.failed} unusable answers, ${summary.alreadyDone} already done, ` +
      `${summary.skipped.length} skipped.`,
  );
  for (const line of summary.skipped) console.log(`  ${line}`);
  if (summary.outdated.length) {
    console.log(
      `\n${summary.outdated.length} saved answer(s) came from older AI instructions and don't count anymore. ` +
        `To redo them (each one costs money again): npm run diagnose -- --redo`,
    );
  }
  if (summary.stoppedBy) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
