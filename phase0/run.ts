import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { diagnose, type DiagnosisResult } from "../src/diagnosis/diagnose.js";
import type { DiagnosisInput } from "../src/diagnosis/schema.js";
import { prepareImage } from "../src/images/prepare.js";
import { fetchRecalls } from "../src/vehicle/recalls.js";
import { decodeVin } from "../src/vehicle/vin.js";
import { listCases, loadCase, toDiagnosisInput, type CaseDeps, type Variant } from "./cases.js";

export type SavedResult = { caseId: string; variant: Variant; actualFix: string; result: DiagnosisResult };

export type RunDeps = CaseDeps & {
  diagnose: (input: DiagnosisInput) => Promise<DiagnosisResult>;
  log: (line: string) => void;
};

async function exists(file: string): Promise<boolean> {
  return fs.access(file).then(
    () => true,
    () => false,
  );
}

/**
 * Diagnoses every case, with and without photos, one call at a time. Cases that
 * already have a result are skipped unless `force`; a broken case is logged and skipped.
 */
export async function runAll(root: string, resultsDir: string, opts: { force: boolean }, deps: RunDeps): Promise<void> {
  await fs.mkdir(resultsDir, { recursive: true });

  for (const dir of await listCases(root)) {
    let testCase;
    try {
      testCase = await loadCase(dir);
    } catch (error) {
      deps.log(`skipped: ${(error as Error).message}`);
      continue;
    }

    const variants: Variant[] = testCase.photoFiles.length ? ["with-photos", "no-photos"] : ["no-photos"];
    for (const variant of variants) {
      const file = path.join(resultsDir, `${testCase.id}.${variant}.json`);
      if (!opts.force && (await exists(file))) continue;

      let input: DiagnosisInput;
      try {
        input = await toDiagnosisInput(testCase, variant, deps);
      } catch (error) {
        deps.log(`${testCase.id} ${variant} skipped: ${(error as Error).message}`);
        continue;
      }

      const result = await deps.diagnose(input);
      const saved: SavedResult = { caseId: testCase.id, variant, actualFix: testCase.actualFix, result };
      await fs.writeFile(file, JSON.stringify(saved, null, 2));
      const outcome = result.status === "ok" ? "ok" : `failed: ${result.reason}`;
      deps.log(`${testCase.id} ${variant} ${outcome} $${result.costUsd.toFixed(2)} ${result.seconds.toFixed(1)}s`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith("--")) ?? "phase0/cases";
  const client = new Anthropic();
  await runAll(root, "phase0/results", { force: args.includes("--force") }, {
    decodeVin,
    fetchRecalls,
    prepareImage,
    diagnose: (input) => diagnose(input, client),
    log: (line) => console.log(line),
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
