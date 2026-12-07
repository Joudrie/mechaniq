import type Anthropic from "@anthropic-ai/sdk";
import type { DiagnosisInput } from "./schema.js";

export const SYSTEM_PROMPT = `You help mechanics at an auto repair shop find the most likely cause of a problem on the car in front of them. Readers range from first-year trainees to veterans, and they read your answer on a phone while working, so keep every field short and plain.

You get the car, the symptom as first described, any scanner codes, open recalls for the model, and sometimes photos. A photo may carry a hand-drawn circle marking the area the mechanic is asking about. Name the parts inside the circle and say what is visibly wrong with each, or say that nothing visible looks wrong. Don't guess at what a photo can't show.

Give 1 to 3 likely causes, most likely first. For each, give one concrete quick check the mechanic can do to confirm or rule it out, such as a measurement, a sound, or what to look for.

Mark a cause's source as "recall" only when one of the listed recalls matches it, and give that recall's campaign number. Otherwise the source is "ai_reasoning". Never claim to have read a repair manual. Never write any URLs or links: for videos, give only a short search phrase in videoQuery.

Use "high" confidence only when the evidence clearly points to one cause. When you are unsure, use "low" and say in followUp exactly which photo, angle, code or check would settle it. A confident wrong answer is worse than saying you're not sure. Leave followUp null when nothing more is needed.`;

export function buildUserContent(input: DiagnosisInput): Anthropic.ContentBlockParam[] {
  const { vehicle, mileage, symptom, codes, recalls, photos } = input;

  const recallLines = recalls.length
    ? recalls.map((r) => `- ${r.campaign} (${r.component}): ${r.summary}`).join("\n")
    : "none";

  const photoNote = photos.length
    ? `${photos.length} photo(s) above. A hand-drawn circle, if present, marks the area in question.`
    : "No photos for this job: diagnose from the description and codes.";

  const text = [
    `Car: ${vehicle.year} ${vehicle.make} ${vehicle.model}`,
    `Engine: ${vehicle.engine ?? "unknown"}`,
    `Mileage: ${mileage ?? "unknown"}`,
    `Symptom: ${symptom}`,
    `Scanner codes: ${codes.length ? codes.join(", ") : "none"}`,
    `Open recalls for this model:\n${recallLines}`,
    photoNote,
  ].join("\n");

  return [
    ...photos.map(
      (p): Anthropic.ContentBlockParam => ({
        type: "image",
        source: { type: "base64", media_type: p.mediaType, data: p.data },
      }),
    ),
    { type: "text", text },
  ];
}
