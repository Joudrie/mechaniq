import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { openApp, phoneWithAi, reply, startApp } from "./harness.js";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

// Long on purpose: real answers run longer than the samples.
const cause = (title: string) => ({
  title, reason: "Metal on metal noise that only happens while braking.", videoQuery: "q", diagramQuery: "d",
  quickCheck: "Look through the wheel with a flashlight and compare inner and outer pad thickness. Under 3 mm on either one means replace.",
  parts: [{ name: "Front pad set", qty: 1, priceLow: 40, priceHigh: 60 }], laborHours: 1.5,
});
const ONE = { partsInPhoto: [], vinNote: null, problems: [{ problem: "Grinding from the front when braking, worse when cold", why: "w", confidence: "medium", followUp: null, causes: [cause("Front brake pads worn to the backing plate"), cause("Seized caliper slide pin")] }] };

async function oneProblemAnswer(height: number) {
  const { phone, sent } = await phoneWithAi(app.browser, reply(ONE));
  const { page, errors } = await openApp(phone, app.url);
  await page.setViewportSize({ width: 375, height });
  await page.locator("#year").selectOption("2010"); await page.locator("#make").selectOption("Toyota");
  await page.waitForFunction(() => [...(document.querySelector("#model") as HTMLSelectElement).options].some((o) => o.value === "Yaris"));
  await page.locator("#model").selectOption("Yaris");
  await page.locator('#tiles [data-area="brakes"]').click();
  await page.locator("#go").click();
  await page.locator("#sendbar").waitFor({ state: "visible" });
  return { phone, page, sent, errors };
}
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;

describe("the answer screen", () => {
  it.each([["a full iPhone screen", 812], ["what Safari leaves between its bars", 635]])("fits the cause, the check and the price above Text owner on %s", async (_name, height) => {
    const { phone, page, errors } = await oneProblemAnswer(height);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    const bar = await box(page, "#sendbar"), price = await box(page, "#dx .price"), title = await box(page, "#dx .top1");
    expect(title.y).toBeGreaterThan(64);
    expect(price.y + price.height).toBeLessThanOrEqual(bar.y);
    expect(bar.y + bar.height).toBeLessThanOrEqual(height + 1);
    expect(await page.locator("#dx .price").innerText()).toContain("$200.00"); // 50 parts + 1.5 hr x $100
    expect(await page.locator("#sms").innerText()).toContain("$200.00");
    expect(await page.locator("#tiles").isVisible()).toBe(false);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("keeps Text owner on screen all the way down", async () => {
    const { phone, page } = await oneProblemAnswer(635);
    for (const at of [0, 0.5, 1]) {
      await page.evaluate((f) => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) * f), at);
      const b = await box(page, "#sms");
      expect(b.y).toBeGreaterThan(64);
      expect(b.y + b.height).toBeLessThanOrEqual(635);
    }
    await phone.close();
  });

  it("opens the job with Edit, says when the answer is out of date, and clears that by diagnosing again", async () => {
    const { phone, page, sent } = await oneProblemAnswer(812);
    expect(await page.locator("#jobLine").innerText()).toContain("2010 Toyota Yaris");
    await page.locator("#edit").click();
    expect(await page.locator("#tiles").isVisible()).toBe(true);
    expect(await page.locator("#sendbar").isVisible()).toBe(false);
    await page.locator("#back").click();
    expect(await page.locator("#stale").isVisible()).toBe(false);
    await page.locator("#edit").click();
    await page.locator('#tiles [data-area="leak"]').click();
    await page.locator("#back").click();
    expect(await page.locator("#stale").isVisible()).toBe(true);
    await page.locator("#edit").click(); await page.locator("#go").click();
    await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(sent).toHaveLength(2);
    expect(await page.locator("#stale").isVisible()).toBe(false);
    await phone.close();
  });

  it("updates the price beside the cause when parts, labor or the cause change", async () => {
    const { phone, page } = await oneProblemAnswer(812);
    await page.locator("#estProbs summary").click();
    await page.locator("[data-hours]").fill("2");
    expect(await page.locator("#dx .price").innerText()).toContain("$250.00");
    await page.locator("#dx .others summary").first().click();
    await page.getByRole("button", { name: "Price this instead" }).click();
    expect(await page.locator("#dx .top1").innerText()).toBe("Seized caliper slide pin");
    expect(await page.locator("#dx .price").innerText()).toContain("$200.00");
    await phone.close();
  });
});
