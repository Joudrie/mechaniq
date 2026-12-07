import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, expect, test } from "vitest";
import { prepareImage, UnsupportedImageError } from "../../src/images/prepare.js";

let tmp: string;
beforeAll(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), "prepare-")); });
afterAll(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

async function writeImage(name: string, width: number, height: number, opts: { orientation?: number } = {}) {
  const file = path.join(tmp, name);
  let img = sharp({ create: { width, height, channels: 3, background: { r: 120, g: 80, b: 40 } } });
  img = name.endsWith(".png") ? img.png() : img.jpeg();
  if (opts.orientation) img = img.withMetadata({ orientation: opts.orientation });
  await img.toFile(file);
  return file;
}

async function decoded(data: string) {
  return sharp(Buffer.from(data, "base64")).metadata();
}

test("shrinks a 4032x3024 photo to 1568 on the long side", async () => {
  const out = await prepareImage(await writeImage("big.jpg", 4032, 3024));
  const meta = await decoded(out.data);
  expect([meta.width, meta.height, meta.format]).toEqual([1568, 1176, "jpeg"]);
  expect(out.mediaType).toBe("image/jpeg");
});

test("leaves a small photo's size alone", async () => {
  const meta = await decoded((await prepareImage(await writeImage("small.jpg", 800, 600))).data);
  expect([meta.width, meta.height]).toEqual([800, 600]);
});

test("converts PNG to JPEG", async () => {
  const out = await prepareImage(await writeImage("shot.png", 640, 480));
  expect(out.mediaType).toBe("image/jpeg");
  expect((await decoded(out.data)).format).toBe("jpeg");
});

test("rejects HEIC with a fix-it message", async () => {
  const file = path.join(tmp, "IMG_0001.HEIC");
  await fs.writeFile(file, "x");
  await expect(prepareImage(file)).rejects.toThrow(UnsupportedImageError);
  await expect(prepareImage(file)).rejects.toThrow(/IMG_0001\.HEIC.*Most Compatible/);
});

test("applies EXIF rotation", async () => {
  const meta = await decoded((await prepareImage(await writeImage("portrait.jpg", 800, 600, { orientation: 6 }))).data);
  expect(meta.width!).toBeLessThan(meta.height!);
});

test("a file that isn't an image gives a clear error naming it", async () => {
  const file = path.join(tmp, "notes.jpg");
  await fs.writeFile(file, "not an image");
  await expect(prepareImage(file)).rejects.toThrow(/notes\.jpg/);
});
