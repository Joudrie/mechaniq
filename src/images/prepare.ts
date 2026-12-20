import path from "node:path";
import sharp from "sharp";
import { PHOTO_QUALITY, PHOTO_SIDE } from "../../site/diagnosis.js";

export type PreparedImage = { mediaType: "image/jpeg"; data: string };

export class UnsupportedImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsupportedImageError";
  }
}

/**
 * Turns a phone photo into what the API accepts: upright (EXIF rotation
 * applied), JPEG, the same size and quality the phone app sends, base64-encoded.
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
      .resize({ width: PHOTO_SIDE, height: PHOTO_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: PHOTO_QUALITY })
      .toBuffer();
    return { mediaType: "image/jpeg", data: buffer.toString("base64") };
  } catch (error) {
    throw new UnsupportedImageError(`${name} could not be read as a photo (${(error as Error).message}).`);
  }
}
