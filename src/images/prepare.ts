import path from "node:path";
import sharp from "sharp";

export type PreparedImage = { mediaType: "image/jpeg"; data: string };

export class UnsupportedImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedImageError";
  }
}

/** Longest side sent to the API, in pixels. */
const MAX_SIDE = 1568;

/**
 * Turns a phone photo into what the API accepts: upright (EXIF rotation
 * applied), JPEG, longest side at most 1568 px, base64-encoded.
 */
export async function prepareImage(filePath: string): Promise<PreparedImage> {
  const name = path.basename(filePath);
  if (/\.hei[cf]$/i.test(name)) {
    throw new UnsupportedImageError(
      `${name} is HEIC. On iPhone set Settings → Camera → Formats → Most Compatible, or export the photo as JPEG.`,
    );
  }

  try {
    const buffer = await sharp(filePath)
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 85 })
      .toBuffer();
    return { mediaType: "image/jpeg", data: buffer.toString("base64") };
  } catch (error) {
    throw new UnsupportedImageError(`${name} could not be read as a photo (${(error as Error).message}).`);
  }
}
