import type { VehicleInfo } from "./vin.js";

export type Recall = { campaign: string; component: string; summary: string };

type NhtsaRecall = { NHTSACampaignNumber?: string; Component?: string; Summary?: string };

/**
 * Recalls NHTSA lists for a year/make/model. Never throws: any network or
 * HTTP failure gives an empty list, because recalls only add context.
 */
export async function fetchRecalls(
  vehicle: Pick<VehicleInfo, "year" | "make" | "model">,
  fetchFn: typeof fetch = fetch,
): Promise<Recall[]> {
  const query = new URLSearchParams({ make: vehicle.make, model: vehicle.model, modelYear: String(vehicle.year) });
  try {
    const response = await fetchFn(`https://api.nhtsa.gov/recalls/recallsByVehicle?${query}`);
    if (!response.ok) return [];
    const body = (await response.json()) as { results?: NhtsaRecall[] };
    return (body.results ?? []).map((r) => ({
      campaign: r.NHTSACampaignNumber ?? "",
      component: r.Component ?? "",
      summary: r.Summary ?? "",
    }));
  } catch {
    return [];
  }
}
