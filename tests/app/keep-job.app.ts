import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { newPhone, openApp, ownerText, runExample, startApp, takePhoto } from "./harness.js";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const saved = (page: Page) => page.waitForTimeout(700);
const highlight = async (page: Page) => {
  await page.locator("#ed").scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  const b = (await page.locator("#ed").boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + 40); await page.mouse.down(); await page.mouse.move(b.x + 160, b.y + 120, { steps: 6 }); await page.mouse.up();
};
const pixels = (page: Page) => page.evaluate(() => {
  const c = document.querySelector("#ed") as HTMLCanvasElement, d = c.getContext("2d")!;
  return { w: c.width, h: c.height, marked: [...d.getImageData(Math.round(c.width * 0.33), Math.round(c.height * 0.35), 1, 1).data], plain: [...d.getImageData(c.width - 5, c.height - 5, 1, 1).data] };
});

describe("keeping the job", () => {
  it("brings back the car, problem, photo, highlight, answer and estimate edits", async () => {
    const { phone } = await newPhone(app.browser);
    const { page, errors } = await openApp(phone, app.url);
    await runExample(page);
    await page.locator("#edit").click();
    await takePhoto(page);
    await highlight(page);
    await page.locator("#back").click();
    await page.locator("#dx [data-c]").first().evaluate((b: HTMLElement) => b.click()); // price another cause
    await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    await page.locator("#estProbs summary").first().click();
    await page.locator("[data-hours]").first().fill("3");
    await saved(page);
    const before = { text: await ownerText(page), px: await pixels(page) };
    await page.reload(); await saved(page);
    expect(await page.locator("#year").inputValue()).toBe("2010");
    expect(await page.locator("#make").inputValue()).toBe("Toyota");
    expect(await page.locator("#model").inputValue()).toBe("Yaris");
    expect(await page.locator("#miles").inputValue()).toBe("142300");
    expect(await page.locator("#prob").inputValue()).toContain("oil spots");
    expect(await page.locator('#tiles [aria-pressed="true"]').allInnerTexts()).toEqual(["Brakes", "Fluid leak"]);
    expect(await ownerText(page)).toBe(before.text);
    expect(before.text).toContain("3 hr");
    expect(Math.abs(before.px.marked[1]! - before.px.plain[1]!)).toBeGreaterThan(20); // the highlight was really drawn
    const px = await pixels(page);
    expect([px.w, px.h]).toEqual([before.px.w, before.px.h]);
    expect(Math.abs(px.marked[1]! - before.px.marked[1]!)).toBeLessThan(6);
    expect(await page.locator("#undo").isEnabled()).toBe(true);
    expect(await page.locator("#jobLine").innerText()).toContain("2010 Toyota Yaris");
    expect(await page.locator("#jobLine").innerText()).toContain("1 photo");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("survives the app being closed and opened with no signal", async () => {
    const { phone, setSignal } = await newPhone(app.browser);
    const first = await openApp(phone, app.url);
    await runExample(first.page); await saved(first.page);
    expect(await first.page.locator("#dx").innerText()).toContain("10V999000");
    await first.page.close();
    setSignal(false);
    const { page, errors } = await openApp(phone, app.url);
    await saved(page);
    expect(await page.locator("#jobLine").innerText()).toContain("2010 Toyota Yaris");
    expect(await page.locator("#dx").innerText()).toContain("10V999000");
    await page.reload(); await saved(page); // and again, still with no signal
    expect(await page.locator("#jobLine").innerText()).toContain("2010 Toyota Yaris");
    expect(await page.locator("#dx").innerText()).toContain("10V999000");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("keeps a half-filled job that was never diagnosed", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    await page.locator('#tiles [data-area="brakes"]').click();
    await page.locator("#prob").fill("Squeals in the morning");
    await page.evaluate(() => dispatchEvent(new Event("pagehide"))); // closed right after typing
    await page.waitForTimeout(80); await page.reload(); await saved(page);
    expect(await page.locator("#prob").inputValue()).toBe("Squeals in the morning");
    expect(await page.locator("#result").isHidden()).toBe(true);
    expect(await page.locator("#resume").isVisible()).toBe(true);
    await page.locator("#resumeNew").click(); await page.locator("#resumeNew").click();
    expect(await page.locator("#prob").inputValue()).toBe("");
    await phone.close();
  });

  it("saves every typed field without a button", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    const typed = { miles: "88000", engine: "2.5L", vin: "1HGCM82633A004352", prob: "Grinds", codes: "P0301" };
    for (const [id, v] of Object.entries(typed)) {
      await page.locator("#" + id).evaluate((el) => { const d = el.closest("details"); if (d) d.open = true; });
      await page.locator("#" + id).fill(v); await saved(page);
      // read what is stored, so leaving the page can't do the saving for us
      const stored = await page.evaluate(() => new Promise<any>((ok) => { const q = indexedDB.open("mechaniq", 1); q.onsuccess = () => { const g = q.result.transaction("job").objectStore("job").get("now"); g.onsuccess = () => ok(g.result); }; }));
      expect(stored?.fields?.[id], id).toBe(v);
    }
    await phone.close();
  });

  it("asks before New job throws work away, then really clears it", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    await runExample(page); await page.locator("#edit").click(); await takePhoto(page); await saved(page); await page.reload(); await saved(page);
    const tab = page.locator('.tabs a[href="#new"]');
    await tab.click();
    expect(await tab.innerText()).toBe("Clear it?");
    expect(await page.locator("#make").inputValue()).toBe("Toyota");
    await tab.click(); await saved(page);
    expect(await tab.innerText()).toBe("New job");
    expect(await page.locator("#tiles").isVisible()).toBe(true);
    await page.reload(); await saved(page);
    expect(await page.locator("#make").inputValue()).toBe("");
    expect(await page.locator("#resume").isHidden()).toBe(true);
    expect(await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open("mechaniq", 1); q.onsuccess = () => { const c = q.result.transaction("photos").objectStore("photos").count(); c.onsuccess = () => ok(c.result); }; }))).toBe(0);
    await phone.close();
  });

  it("says so when the phone can't save", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.addInitScript(() => { indexedDB.open = () => { throw new Error("no storage"); }; });
    const { page, errors } = await openApp(phone, app.url);
    expect(await page.locator("#noSave").isVisible()).toBe(true);
    await runExample(page);
    expect(await page.locator("#estimate").isVisible()).toBe(true);
    expect(errors).toEqual([]);
    await phone.close();
  });
});
