import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { listCases, loadCase, toDiagnosisInput } from "../../phase0/cases.js";
import { requestFor } from "../../src/diagnosis/diagnose.js";
import { InvalidVinError } from "../../src/vehicle/vin.js";
import { fakeDeps, sampleCase, validJson, writeCase, yaris } from "./fixtures.js";

let root: string;
beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), "cases-")); });
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });

describe("toDiagnosisInput", () => {
  test("does not send actualFix", async () => {
    const input = await toDiagnosisInput({ ...sampleCase, actualFix: "UNIQUE-FIX-MARKER" }, "with-photos", fakeDeps());
    expect(JSON.stringify(input)).not.toContain("UNIQUE-FIX-MARKER");
    expect(JSON.stringify(requestFor(input))).not.toContain("UNIQUE-FIX-MARKER");
  });

  test("with-photos prepares every photo", async () => {
    const deps = fakeDeps();
    const input = await toDiagnosisInput({ ...sampleCase, photoFiles: ["/a.jpg", "/b.jpg"] }, "with-photos", deps);
    expect(input.photos).toHaveLength(2);
    expect(deps.prepareImage).toHaveBeenCalledTimes(2);
  });

  test("no-photos variant sends no images", async () => {
    const deps = fakeDeps();
    const input = await toDiagnosisInput(sampleCase, "no-photos", deps);
    expect(input.photos).toEqual([]);
    expect(deps.prepareImage).not.toHaveBeenCalled();
  });

  test("passes symptom, codes, mileage and recalls through", async () => {
    const recalls = [{ campaign: "10V017000", component: "BRAKES", summary: "s" }];
    const input = await toDiagnosisInput(sampleCase, "no-photos", fakeDeps({ fetchRecalls: vi.fn(async () => recalls) }));
    expect(input).toMatchObject({ symptom: sampleCase.symptom, codes: ["C1241"], mileage: 142300, recalls });
  });

  test("VIN decode wins over case fields", async () => {
    const input = await toDiagnosisInput({ ...sampleCase, year: 2009, make: "HONDA", model: "Fit" }, "no-photos", fakeDeps());
    expect(input.vehicle).toEqual(yaris);
  });

  test("undecodable VIN falls back to case year/make/model", async () => {
    const deps = fakeDeps({ decodeVin: vi.fn(async () => null) });
    const input = await toDiagnosisInput({ ...sampleCase, year: 2010, make: "TOYOTA", model: "Yaris" }, "no-photos", deps);
    expect(input.vehicle).toEqual({ year: 2010, make: "TOYOTA", model: "Yaris", engine: null });
  });

  test("malformed VIN with case year/make/model falls back too", async () => {
    const deps = fakeDeps({ decodeVin: vi.fn(async () => { throw new InvalidVinError("ABC"); }) });
    const input = await toDiagnosisInput({ ...sampleCase, vin: "ABC", year: 2010, make: "TOYOTA", model: "Yaris" }, "no-photos", deps);
    expect(input.vehicle.model).toBe("Yaris");
  });

  test("no VIN at all uses case fields without calling decode", async () => {
    const deps = fakeDeps();
    await toDiagnosisInput({ ...sampleCase, vin: null, year: 2010, make: "TOYOTA", model: "Yaris" }, "no-photos", deps);
    expect(deps.decodeVin).not.toHaveBeenCalled();
  });

  test("undecodable VIN and no year/make/model → throws naming the case", async () => {
    const deps = fakeDeps({ decodeVin: vi.fn(async () => null) });
    await expect(toDiagnosisInput({ ...sampleCase, id: "case-07" }, "no-photos", deps)).rejects.toThrow(/case-07/);
  });
});

describe("loadCase", () => {
  test("reads case.json and finds photos sorted by name", async () => {
    const dir = await writeCase(root, "case-01", validJson, ["b.JPG", "a.jpeg", "notes.txt", "c.png", "d.HEIC"]);
    const c = await loadCase(dir);
    expect(c.id).toBe("case-01");
    expect(c.photoFiles.map((f) => path.basename(f))).toEqual(["a.jpeg", "b.JPG", "c.png", "d.HEIC"]);
    expect(c).toMatchObject({ vin: validJson.vin, symptom: "Grinding noise", actualFix: "Pads worn", codes: [] });
  });

  test("missing optional fields default to null and []", async () => {
    const dir = await writeCase(root, "case-02", { vin: validJson.vin, symptom: "s", actualFix: "f" });
    expect(await loadCase(dir)).toMatchObject({ year: null, make: null, model: null, mileage: null, codes: [] });
  });

  test("rejects a folder with no actualFix", async () => {
    const dir = await writeCase(root, "case-03", { ...validJson, actualFix: "" });
    await expect(loadCase(dir)).rejects.toThrow(/case-03.*actualFix/);
  });

  test("rejects a folder with no symptom", async () => {
    const dir = await writeCase(root, "case-04", { ...validJson, symptom: " " });
    await expect(loadCase(dir)).rejects.toThrow(/case-04.*symptom/);
  });

  test("rejects a folder with neither VIN nor year/make/model", async () => {
    const dir = await writeCase(root, "case-05", { ...validJson, vin: null });
    await expect(loadCase(dir)).rejects.toThrow(/case-05/);
  });

  test("keeps what would be tapped, spelled the app's way", async () => {
    const dir = await writeCase(root, "case-07", { ...validJson, tapped: [{ area: "Brakes", symptoms: ["grinding"] }], when: ["when braking"], where: ["Front left"] });
    expect(await loadCase(dir)).toMatchObject({ tapped: [{ area: "brakes", symptoms: ["Grinding"] }], when: ["When braking"], where: ["Front left"] });
  });

  test("refuses a word the app has no button for, and lists the ones it has", async () => {
    const area = await writeCase(root, "case-08", { ...validJson, tapped: [{ area: "breaks", symptoms: [] }] });
    await expect(loadCase(area)).rejects.toThrow(/case-08: tapped area has "breaks".*brakes/);
    const sym = await writeCase(root, "case-09", { ...validJson, tapped: [{ area: "brakes", symptoms: ["Whine"] }] });
    await expect(loadCase(sym)).rejects.toThrow(/brakes symptoms has "Whine".*Squeal/);
  });

  test("bad JSON names the folder", async () => {
    const dir = await writeCase(root, "case-06", "{ not json");
    await expect(loadCase(dir)).rejects.toThrow(/case-06/);
  });
});

test("listCases skips _example, hidden folders and files", async () => {
  await writeCase(root, "case-02", validJson);
  await writeCase(root, "case-01", validJson);
  await writeCase(root, "_example", validJson);
  await fs.mkdir(path.join(root, ".DS_Store_dir"));
  await fs.writeFile(path.join(root, "README.txt"), "x");
  expect((await listCases(root)).map((d) => path.basename(d))).toEqual(["case-01", "case-02"]);
});
