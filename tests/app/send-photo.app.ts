import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { highlight, newPhone, openApp, runExample, savedJobs, startApp, takePhoto, type App } from "./harness.js";

let app: App;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

/** A phone whose share sheet is stood in. `outcome` is what happens after it opens. */
async function phoneThatShares(outcome: "sent" | "cancelled" | "broken") {
  const { phone } = await newPhone(app.browser);
  await phone.addInitScript((how) => {
    const w = window as any; w.shared = [];
    Object.defineProperty(navigator, "canShare", { value: (d: any) => d.files.every((f: File) => f.type === "image/jpeg") });
    Object.defineProperty(navigator, "share", { value: async (d: any) => {
      if (how === "cancelled") throw new DOMException("x", "AbortError");
      if (how === "broken") throw new DOMException("x", "NotAllowedError");
      const img = await createImageBitmap(d.files[0]), c = new OffscreenCanvas(img.width, img.height), x = c.getContext("2d")!; x.drawImage(img, 0, 0);
      const px = x.getImageData(0, 0, img.width, img.height).data; let marked = 0;
      for (let i = 0; i < px.length; i += 4) if (Math.abs(px[i + 1]! - 112) > 15) marked++;
      w.shared.push({ text: d.text, names: d.files.map((f: File) => f.name), w: img.width, marked });
    } });
  }, outcome);
  const { page, errors } = await openApp(phone, app.url);
  await runExample(page);
  await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
  expect(await page.locator("#sendPhoto").isVisible()).toBe(false); // no photo yet
  await page.locator("#edit").click(); await takePhoto(page); await highlight(page); await page.locator("#back").click();
  await page.locator("#sendPhoto").waitFor({ state: "visible" }); // added after the answer, without diagnosing again
  expect(await page.locator("#dxPhoto").isVisible()).toBe(true);
  return { phone, page, errors };
}
const jobs = async (page: Page) => { await page.waitForTimeout(150); return (await savedJobs(page)).length; };

describe("sending the photo", () => {
  it("shares the marked photo with the same text the owner would get", async () => {
    const { phone, page, errors } = await phoneThatShares("sent");
    await page.locator("#sendPhoto").tap();
    await page.getByText("Shared with the photo").waitFor();
    const [s] = await page.evaluate(() => (window as any).shared);
    expect(s.names).toEqual(["2010 Toyota Yaris 1.jpg"]);
    expect(s.w).toBe(400);
    expect(s.marked).toBeGreaterThan(1000); // the highlight is in the picture
    expect(s.text.startsWith("SAMPLE, DO NOT QUOTE")).toBe(true);
    expect(s.text).toContain("SAMPLE TOTAL: $533.50");
    expect(await jobs(page)).toBe(1);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("doesn't log a job that was cancelled, and says so when sharing fails", async () => {
    const a = await phoneThatShares("cancelled");
    await a.page.locator("#sendPhoto").tap(); await a.page.waitForTimeout(200);
    expect(await jobs(a.page)).toBe(0);
    expect(await a.page.locator("#sendOk").isVisible()).toBe(false);
    await a.phone.close();
    const b = await phoneThatShares("broken");
    await b.page.locator("#sendPhoto").tap();
    await b.page.getByText("Text owner still works").waitFor();
    expect(await jobs(b.page)).toBe(0);
    await b.phone.close();
  });

  it("asks for the labor rate first, like Text owner does", async () => {
    const { phone, page } = await phoneThatShares("sent");
    await page.evaluate(() => localStorage.removeItem("mq.rates")); await page.waitForTimeout(600); await page.reload();
    await page.locator("#sendPhoto").waitFor({ state: "visible" });
    await page.locator("#sendPhoto").tap();
    expect(await page.locator("#rateErr").isVisible()).toBe(true);
    expect(await page.evaluate(() => (window as any).shared.length)).toBe(0);
    await phone.close();
  });

  it("stays out of the way on phones that can't share a picture", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
    const { page, errors } = await openApp(phone, app.url);
    await runExample(page); await page.locator("#edit").click(); await takePhoto(page); await page.locator("#back").click(); await page.waitForTimeout(400);
    expect(await page.locator("#sendPhoto").isVisible()).toBe(false);
    expect(errors).toEqual([]);
    await phone.close();
  });
});
