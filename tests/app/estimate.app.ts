import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPhone, openApp, ownerText, runExample, startApp } from "./harness.js";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

describe("the estimate that goes to the owner", () => {
  it("can't go out until labor has a price, or the mechanic picks parts only", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    await runExample(page);
    expect(await page.locator("#sms").getAttribute("href")).toBeNull();
    expect(await page.locator("#dx .price").first().innerText()).toMatch(/not priced\s*Parts \$157\.50/);
    await page.locator("#sms").click();
    expect(await page.locator("#rateErr").isVisible()).toBe(true);
    await page.locator("#partsOnly").click();
    expect(await ownerText(page)).toContain("PARTS TOTAL, NO LABOR: $197.50");
    await page.locator("#addRate").click(); await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    expect(await ownerText(page)).toContain("SAMPLE TOTAL: $533.50"); // 197.50 parts + 2.8 hr x $120
    await phone.close();
  });

  it("marks samples so nobody quotes them", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    await page.evaluate(() => localStorage.setItem("mq.rates", JSON.stringify({ laborRate: 100 })));
    await page.reload(); await page.waitForTimeout(400); await runExample(page);
    const text = await ownerText(page);
    expect(text.startsWith("SAMPLE, DO NOT QUOTE")).toBe(true);
    expect(text).not.toMatch(/confidence|RECOMMENDED/);
    expect(await page.locator("#dx").innerText()).not.toMatch(/confidence/i);
    await phone.close();
  });
});
