import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { highlight, newPhone, openApp, runExample, savedJobs, startApp, takePhoto, type App } from "./harness.js";

let app: App;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

async function pdfFrom(page: Page, tap: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent("download"), tap()]);
  return { name: file.suggestedFilename(), raw: (await readFile((await file.path())!)).toString("latin1") };
}

describe("the owner's page", () => {
  it("comes from a new estimate with its photo, and the same one comes back out of History", async () => {
    const { phone } = await newPhone(app.browser);
    const { page, errors } = await openApp(phone, app.url);
    await runExample(page);
    await page.locator("#sendPdf").tap();
    expect(await page.locator("#rateErr").isVisible()).toBe(true); // no free labor on paper either
    await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    await page.locator("#edit").click(); await takePhoto(page); await highlight(page); await page.locator("#back").click();
    const now = await pdfFrom(page, () => page.locator("#sendPdf").tap());
    expect(now.name).toBe("SAMPLE 2010 Toyota Yaris estimate.pdf");
    expect(now.raw).toContain("/Count 1");
    expect(now.raw).toContain("($533.50) Tj");
    expect(now.raw).toContain("SAMPLE, DO NOT QUOTE");
    expect(now.raw.match(/\/Subtype \/Image \/Width 400 \/Height 300/g)).toHaveLength(1);
    await page.getByText("PDF made. Saved in History.").waitFor(); await page.waitForTimeout(400);
    expect(await savedJobs(page)).toHaveLength(1);
    await page.locator('.tabs a[href="#history"]').click();
    await page.getByText("Show the estimate").tap();
    const later = await pdfFrom(page, () => page.locator("[data-pdf]").tap());
    expect(later.raw).toBe(now.raw);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("goes to the phone's share sheet when there is one, and backing out saves nothing", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.addInitScript(() => {
      const w = window as any; w.shared = []; w.backOut = true;
      Object.defineProperty(navigator, "canShare", { value: () => true });
      Object.defineProperty(navigator, "share", { value: async (d: any) => { if (w.backOut) throw new DOMException("x", "AbortError"); w.shared.push([d.files[0].name, d.files[0].type]); } });
    });
    const { page } = await openApp(phone, app.url);
    await runExample(page); await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    await page.locator("#sendPdf").tap(); await page.waitForTimeout(300);
    expect(await savedJobs(page)).toEqual([]);
    await page.evaluate(() => { (window as any).backOut = false; });
    await page.locator("#sendPdf").tap(); await page.getByText("PDF made").waitFor();
    expect(await page.evaluate(() => (window as any).shared)).toEqual([["SAMPLE 2010 Toyota Yaris estimate.pdf", "application/pdf"]]);
    await phone.close();
  });
});
