import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BrowserContext, Page } from "playwright-core";
import { newPhone, openApp, savedJobs, startApp, type App } from "./harness.js";

let app: App;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const problem = (chosenTitle: string, hours: number, chosen = 0) => ({ label: "Grinding", area: "brakes", confidence: "medium", causes: ["a", "b"], chosen, chosenTitle, ruledOut: [], lines: [], hours });
const job = (n: number, problems: unknown[], extra = {}) => ({ id: "j" + n, createdAt: Date.UTC(2026, 11, n, 17), car: `20${10 + n} Toyota Yaris`, problems, totals: { total: 100 + n }, text: "ESTIMATE", ...extra });

async function recent(jobs: unknown[]): Promise<{ phone: BrowserContext; page: Page; errors: string[] }> {
  const { phone } = await newPhone(app.browser);
  await phone.grantPermissions(["clipboard-read", "clipboard-write"]);
  await phone.addInitScript((list) => { if (!localStorage.getItem("mq.jobs")) localStorage.setItem("mq.jobs", list); }, JSON.stringify(jobs));
  const { page, errors } = await openApp(phone, app.url + "#history");
  return { phone, page, errors };
}
const card = (page: Page, id: string) => page.locator(`.job[data-id="${id}"]`);

describe("recording the real fix", () => {
  it("takes one tap and the hours when it was right", async () => {
    const { phone, page, errors } = await recent([job(1, [problem("Worn pads", 1.6)])]);
    expect(await page.locator("#score").isVisible()).toBe(false);
    const c = card(page, "j1");
    await c.getByText("After the repair: was it right?").tap();
    await c.getByRole("button", { name: "Right" }).tap();
    await c.getByLabel("Hours it took").fill("1.8");
    expect(await c.locator("[data-ocsum]").innerText()).toBe("Right · took 1.8 hr");
    expect(await page.locator("#scoreTop").innerText()).toBe("Right on 1 of 1");
    expect(await page.locator("#scoreMore").innerText()).toBe("Its first answer was right on 1 of 1. Repairs took 1.8 hr, estimates said 1.6 hr.");
    await page.reload(); await page.waitForTimeout(400);
    expect(await card(page, "j1").locator("[data-ocsum]").innerText()).toBe("Right · took 1.8 hr");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("asks what it really was when it was wrong, and a second tap takes it back", async () => {
    const { phone, page } = await recent([job(1, [problem("Worn pads", 1.6)]), job(2, [problem("Bad battery", 0.5, 1)])]);
    const one = card(page, "j1"), two = card(page, "j2");
    await one.locator("summary").first().tap(); await one.getByRole("button", { name: "Wrong" }).tap();
    await one.getByLabel("What was it?").fill("Seized caliper");
    await two.locator("summary").first().tap(); await two.getByRole("button", { name: "Right" }).tap();
    expect(await one.locator("[data-ocsum]").innerText()).toBe("Wrong: Seized caliper");
    const fresh = await openApp(phone, app.url + "#recent"); // the old address still works
    expect(await fresh.page.evaluate(() => scrollY)).toBe(0); // opening History starts at the score
    await fresh.page.close();
    expect(await page.locator("#scoreTop").innerText()).toBe("Right on 1 of 2");
    expect(await page.locator("#scoreMore").innerText()).toBe("Its first answer was right on 0 of 2."); // the battery was its second answer
    await page.locator("#copyRes").tap();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toContain("Said: Worn pads. Wrong, it was: Seized caliper.");
    expect(text).toContain("Said: Bad battery. Right.");
    await one.getByRole("button", { name: "Wrong" }).tap();
    expect(await page.locator("#scoreTop").innerText()).toBe("Right on 1 of 1");
    await phone.close();
  });

  it("handles two problems and a cause that was never found", async () => {
    const { phone, page } = await recent([job(1, [problem("Worn pads", 1.6), problem("Not found yet", 0, -1)])]);
    const c = card(page, "j1");
    await c.locator("summary").first().tap();
    expect(await c.getByRole("button", { name: "Right" }).count()).toBe(1); // nothing to judge on the second one
    await c.locator('[data-i="1"]').getByLabel("What was it?").fill("Wheel bearing");
    expect(await c.locator("[data-ocsum]").innerText()).toBe("1 of 2 recorded");
    await c.getByRole("button", { name: "Right" }).tap();
    expect(await c.locator("[data-ocsum]").innerText()).toBe("Wrong: Wheel bearing");
    expect(await page.locator("#scoreTop").innerText()).toBe("Right on 1 of 2");
    await phone.close();
  });

  it("never counts samples, and keeps older jobs a tap away", async () => {
    const many = Array.from({ length: 34 }, (_, i) => job(i + 1, [problem("Worn pads", 1)], { id: "m" + i }));
    const { phone, page } = await recent([job(1, [problem("Worn pads", 1)], { id: "s1", sample: true }), job(2, [problem("Worn pads", 1)], { id: "s2", text: "Pads 1 × $5 (sample price)" }), ...many]);
    expect(await card(page, "s1").getByText("was it right").count()).toBe(0);
    expect(await card(page, "s2").getByText("was it right").count()).toBe(0);
    expect(await page.locator(".job").count()).toBe(30);
    await page.getByRole("button", { name: "Show 6 older" }).tap();
    expect(await page.locator(".job").count()).toBe(36);
    await phone.close();
  });

  it("keeps the result when the same job is sent again", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { page } = await openApp(phone, app.url);
    await page.locator("#example").click();
    await page.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).value === "Yaris");
    await page.locator("#go").click(); await page.locator("#sendbar").waitFor({ state: "visible" });
    await page.locator("#partsOnly").click(); await page.locator("#copy").click();
    await page.locator('.tabs a[href="#history"]').click();
    expect(await page.locator(".job").count()).toBe(1);
    await page.waitForTimeout(150);
    const [first] = await savedJobs(page);
    expect(first.sample).toBe(true);
    // record on it directly (samples never ask), then send again
    await page.evaluate((j) => new Promise<void>((ok) => { const q = indexedDB.open("mechaniq-history", 1); q.onsuccess = () => { j.problems[0].outcome = { right: true, hours: 2 }; const t = q.result.transaction("jobs", "readwrite"); t.objectStore("jobs").put(j, j.id); t.oncomplete = () => { q.result.close(); ok(); }; }; }), first);
    await page.reload(); await page.waitForTimeout(700);
    await page.locator('.tabs a[href="#new"]').click();
    await page.locator("#copy").click(); await page.waitForTimeout(150);
    const after = await savedJobs(page);
    expect(after.map((j) => j.problems[0].outcome)).toEqual([{ right: true, hours: 2 }]);
    expect(after[0].createdAt).toBe(first.createdAt); // still filed under the day it was done
    await phone.close();
  });
});
