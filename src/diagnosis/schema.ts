import { z } from "zod";
import type { PreparedImage } from "../images/prepare.js";
import type { Recall } from "../vehicle/recalls.js";
import type { VehicleInfo } from "../vehicle/vin.js";

/** Everything the diagnosis sees about one job. The real fix is never part of it. */
export type DiagnosisInput = {
  vehicle: VehicleInfo;
  mileage: number | null;
  symptom: string;
  codes: string[];
  recalls: Recall[];
  photos: PreparedImage[];
};

export const DiagnosisSchema = z.object({
  partsInPhoto: z
    .array(z.object({ name: z.string(), observation: z.string() }))
    .describe("Parts inside the circled area and what is visibly wrong with each; empty when there are no photos."),
  causes: z
    .array(
      z.object({
        title: z.string().describe("The likely cause, in a few words."),
        reason: z.string().describe("One sentence: why it's on the list."),
        quickCheck: z.string().describe("One concrete check that confirms or rules it out."),
        source: z.enum(["recall", "ai_reasoning"]),
        recallCampaign: z.string().nullable().describe("NHTSA campaign number when source is recall, else null."),
        videoQuery: z.string().describe("Short search phrase for a repair video, without the car's name."),
      }),
    )
    .min(1)
    .describe("1 to 3 likely causes, most likely first."),
  confidence: z.enum(["high", "medium", "low"]),
  followUp: z.string().nullable().describe("When unsure: the photo, angle, code or check that would settle it."),
});

export type Diagnosis = z.infer<typeof DiagnosisSchema>;
