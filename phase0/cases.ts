import fs from "node:fs/promises";
import path from "node:path";
import type { prepareImage } from "../src/images/prepare.js";
import type { DiagnosisInput } from "../src/diagnosis/schema.js";
import type { fetchRecalls } from "../src/vehicle/recalls.js";
import type { decodeVin, VehicleInfo } from "../src/vehicle/vin.js";

/** One car whose fix is already known. `actualFix` is for grading only and never reaches the AI. */
export type TestCase = {
  id: string;
  dir: string;
  vin: string | null;
  year: number | null;
  make: string | null;
  model: string | null;
  mileage: number | null;
  symptom: string;
  codes: string[];
  actualFix: string;
  photoFiles: string[];
};

export type Variant = "with-photos" | "no-photos";

export type CaseDeps = {
  decodeVin: typeof decodeVin;
  fetchRecalls: typeof fetchRecalls;
  prepareImage: typeof prepareImage;
};

const PHOTO_EXTENSIONS = /\.(jpe?g|png|hei[cf])$/i;

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function loadCase(dir: string): Promise<TestCase> {
  const id = path.basename(dir);
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(await fs.readFile(path.join(dir, "case.json"), "utf8"));
  } catch (error) {
    throw new Error(`${id}: can't read case.json (${(error as Error).message})`);
  }

  const c: TestCase = {
    id,
    dir,
    vin: text(raw.vin),
    year: num(raw.year),
    make: text(raw.make),
    model: text(raw.model),
    mileage: num(raw.mileage),
    symptom: text(raw.symptom) ?? "",
    codes: Array.isArray(raw.codes) ? raw.codes.map(String).filter((s) => s.trim()) : [],
    actualFix: text(raw.actualFix) ?? "",
    photoFiles: [],
  };
  if (!c.symptom) throw new Error(`${id}: case.json needs a symptom`);
  if (!c.actualFix) throw new Error(`${id}: case.json needs an actualFix`);
  if (!c.vin && !(c.year && c.make && c.model)) throw new Error(`${id}: case.json needs a vin, or year + make + model`);

  const files = (await fs.readdir(dir)).filter((f) => PHOTO_EXTENSIONS.test(f)).sort();
  c.photoFiles = files.map((f) => path.join(dir, f));
  return c;
}

export async function listCases(root: string): Promise<string[]> {
  const entries = await fs.readdir(root, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("_") && !e.name.startsWith("."))
    .map((e) => path.join(root, e.name))
    .sort();
}

async function resolveVehicle(c: TestCase, deps: CaseDeps): Promise<VehicleInfo> {
  if (c.vin) {
    try {
      const decoded = await deps.decodeVin(c.vin);
      if (decoded) return decoded;
    } catch {
      // Malformed VIN: fall through to the typed-in fields.
    }
  }
  if (c.year && c.make && c.model) return { year: c.year, make: c.make, model: c.model, engine: null };
  throw new Error(`${c.id}: VIN ${c.vin ?? "(none)"} couldn't be decoded; add year, make and model to case.json`);
}

/** Builds what the AI sees. Copies field by field so actualFix can't slip through. */
export async function toDiagnosisInput(c: TestCase, variant: Variant, deps: CaseDeps): Promise<DiagnosisInput> {
  const vehicle = await resolveVehicle(c, deps);
  const recalls = await deps.fetchRecalls(vehicle);
  const photos = variant === "with-photos" ? await Promise.all(c.photoFiles.map((f) => deps.prepareImage(f))) : [];
  return { vehicle, mileage: c.mileage, symptom: c.symptom, codes: c.codes, recalls, photos };
}
