import fs from "node:fs/promises";
import path from "node:path";
import { vi } from "vitest";
import type { CaseDeps, TestCase } from "../../phase0/cases.js";

export const yaris = { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" };

export const sampleCase: TestCase = {
  id: "case-01",
  dir: "/cases/case-01",
  vin: "JTDBT923X71012345",
  year: null,
  make: null,
  model: null,
  mileage: 142300,
  tapped: [{ area: "brakes", symptoms: ["Grinding"] }],
  when: ["When braking"],
  where: ["Front left"],
  symptom: "Grinding noise from front when braking",
  codes: ["C1241"],
  actualFix: "Front pads worn to backing plate",
  photoFiles: ["/cases/case-01/1.jpg"],
};

export function fakeDeps(overrides: Partial<CaseDeps> = {}): CaseDeps & { [K in keyof CaseDeps]: ReturnType<typeof vi.fn> } {
  return {
    decodeVin: vi.fn(async () => yaris),
    fetchRecalls: vi.fn(async () => []),
    fetchComplaints: vi.fn(async () => null),
    prepareImage: vi.fn(async () => ({ mediaType: "image/jpeg" as const, data: "AAAA" })),
    ...overrides,
  } as never;
}

export async function writeCase(root: string, id: string, json: unknown, photos: string[] = []) {
  const dir = path.join(root, id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "case.json"), typeof json === "string" ? json : JSON.stringify(json));
  for (const p of photos) await fs.writeFile(path.join(dir, p), "x");
  return dir;
}

export const validJson = {
  vin: "JTDBT923X71012345", year: null, make: null, model: null, mileage: 142300,
  symptom: "Grinding noise", codes: [], actualFix: "Pads worn",
};
