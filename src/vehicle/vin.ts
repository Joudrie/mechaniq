export type VehicleInfo = { year: number; make: string; model: string; engine: string | null };

export class InvalidVinError extends Error {
  constructor(vin: string) {
    super(`"${vin}" is not a valid VIN: it must be 17 letters and digits, without I, O or Q.`);
    this.name = "InvalidVinError";
  }
}

const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

function normalise(vin: string): string {
  return vin.trim().toUpperCase();
}

export function isValidVin(vin: string): boolean {
  return VIN_PATTERN.test(normalise(vin));
}

type VpicResult = {
  ModelYear?: string;
  Make?: string;
  Model?: string;
  DisplacementL?: string;
  EngineCylinders?: string;
};

/**
 * Decodes a VIN with NHTSA vPIC. Throws InvalidVinError for a malformed VIN;
 * returns null when vPIC can't decode it or can't be reached, so callers can
 * fall back to a typed-in year/make/model.
 */
export async function decodeVin(vin: string, fetchFn: typeof fetch = fetch): Promise<VehicleInfo | null> {
  const clean = normalise(vin);
  if (!VIN_PATTERN.test(clean)) throw new InvalidVinError(vin);

  let result: VpicResult | undefined;
  try {
    const response = await fetchFn(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${clean}?format=json`);
    if (!response.ok) return null;
    const body = (await response.json()) as { Results?: VpicResult[] };
    result = body.Results?.[0];
  } catch {
    return null;
  }

  const year = Number(result?.ModelYear);
  const make = result?.Make?.trim();
  const model = result?.Model?.trim();
  if (!year || !make || !model) return null;

  const displacement = result?.DisplacementL?.trim();
  const cylinders = result?.EngineCylinders?.trim();
  const engine = displacement && cylinders ? `${Number(displacement)}L ${cylinders}-cyl` : null;
  return { year, make, model, engine };
}
