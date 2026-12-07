import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { runAll } from "../../phase0/run.js";
import type { DiagnosisResult } from "../../src/diagnosis/diagnose.js";
import { fakeDeps, validJson, writeCase } from "./fixtures.js";

let root: string;
let results: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "run-"));
  results = path.join(root, "results");
  await fs.mkdir(path.join(root, "cases"));
});
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

const stubResult: DiagnosisResult = { status: "failed", reason: "stub", costUsd: 0.1, seconds: 1 };
function deps() {
  return { ...fakeDeps(), diagnose: vi.fn(async () => stubResult), log: vi.fn() };
}
const cases = () => path.join(root, "cases");
const written = async () => (await fs.readdir(results)).sort();

test("writes one result per case and variant, with the real fix alongside", async () => {
  await writeCase(cases(), "case-01", validJson, ["1.jpg"]);
  await runAll(cases(), results, { force: false }, deps());
  expect(await written()).toEqual(["case-01.no-photos.json", "case-01.with-photos.json"]);
  const saved = JSON.parse(await fs.readFile(path.join(results, "case-01.with-photos.json"), "utf8"));
  expect(saved).toEqual({ caseId: "case-01", variant: "with-photos", actualFix: "Pads worn", result: stubResult });
});

test("case without photos only runs no-photos", async () => {
  await writeCase(cases(), "case-01", validJson);
  await runAll(cases(), results, { force: false }, deps());
  expect(await written()).toEqual(["case-01.no-photos.json"]);
});

test("skips cases that already have results", async () => {
  await writeCase(cases(), "case-01", validJson, ["1.jpg"]);
  await fs.mkdir(results, { recursive: true });
  await fs.writeFile(path.join(results, "case-01.with-photos.json"), "{}");
  const d = deps();
  await runAll(cases(), results, { force: false }, d);
  expect(d.diagnose).toHaveBeenCalledTimes(1);
  expect(await fs.readFile(path.join(results, "case-01.with-photos.json"), "utf8")).toBe("{}");
});

test("--force re-runs everything", async () => {
  await writeCase(cases(), "case-01", validJson, ["1.jpg"]);
  await fs.mkdir(results, { recursive: true });
  await fs.writeFile(path.join(results, "case-01.with-photos.json"), "{}");
  const d = deps();
  await runAll(cases(), results, { force: true }, d);
  expect(d.diagnose).toHaveBeenCalledTimes(2);
});

test("one broken case doesn't stop the batch", async () => {
  await writeCase(cases(), "case-01", validJson);
  await writeCase(cases(), "case-02", "{ broken");
  await writeCase(cases(), "case-03", validJson);
  const d = deps();
  await runAll(cases(), results, { force: false }, d);
  expect(await written()).toEqual(["case-01.no-photos.json", "case-03.no-photos.json"]);
  expect(d.log).toHaveBeenCalledWith(expect.stringMatching(/case-02/));
});

test("a photo that can't be prepared skips only that variant", async () => {
  await writeCase(cases(), "case-01", validJson, ["1.HEIC"]);
  const d = { ...deps(), prepareImage: vi.fn(async () => { throw new Error("1.HEIC is HEIC"); }) };
  await runAll(cases(), results, { force: false }, d);
  expect(await written()).toEqual(["case-01.no-photos.json"]);
  expect(d.log).toHaveBeenCalledWith(expect.stringMatching(/case-01 with-photos.*HEIC/));
});
