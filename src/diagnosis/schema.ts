import { makeName, type Complaint, type Diagnosis, type Job, type Nhtsa, type Recall } from "../../site/diagnosis.js";
import type { PreparedImage } from "../images/prepare.js";
import type { VehicleInfo } from "../vehicle/vin.js";

export type { Diagnosis };

/** Everything the diagnosis sees about one job. The real fix is never part of it. */
export type DiagnosisInput = {
  vehicle: VehicleInfo;
  vin: string | null;
  mileage: number | null;
  /** What the mechanic would tap: problem areas with their symptoms, when, and where. */
  tapped: { area: string; symptoms: string[] }[];
  when: string[];
  where: string[];
  symptom: string;
  codes: string[];
  /** Null when NHTSA couldn't be reached, which is not the same as none. */
  recalls: Recall[] | null;
  complaints: { car: string; list: Complaint[] } | null;
  photos: PreparedImage[];
};

/** A test car, written the way the phone app writes a job. */
export function toJob(input: DiagnosisInput): { job: Job; nhtsa: Nhtsa } {
  const { vehicle } = input;
  return {
    job: {
      car: `${vehicle.year} ${makeName(vehicle.make)} ${vehicle.model}`,
      engine: vehicle.engine ?? "",
      miles: input.mileage === null ? "" : String(input.mileage),
      vin: (input.vin ?? "").trim().toUpperCase(),
      areas: input.tapped.map((t) => ({ area: t.area, sym: t.symptoms })),
      when: input.when,
      where: input.where,
      problem: input.symptom,
      codes: input.codes.map((c) => c.trim().toUpperCase()),
    },
    nhtsa: { recalls: input.recalls, complaints: input.complaints?.list ?? null, complaintsCar: input.complaints?.car ?? "" },
  };
}
