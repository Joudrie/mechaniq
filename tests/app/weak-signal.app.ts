import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { BrowserContext, Page } from "playwright-core";
import { newPhone, openApp, ownerText, phoneWithAi, reply, runExample, startApp, type App } from "./harness.js";

let app: App;
beforeEach(async () => { app = await startApp(); });
afterEach(async () => { await app.stop(); });

const ANSWER = reply({ partsInPhoto: [], vinNote: null, problems: [{ problem: "Grinding", why: "w", confidence: "medium", followUp: null, causes: [{ title: "Front pads worn out", reason: "r", quickCheck: "c", videoQuery: "q", diagramQuery: "d", parts: [], laborHours: 1 }] }] });

/** Waits until the app has put itself on the phone. */
const installed = (page: Page) => page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated" && !!(await caches.match(location.origin + "/")));
async function noSignal(phone: BrowserContext, off = true) { app.setServer(!off); await phone.setOffline(off); }
async function fillJob(page: Page) {
  await page.locator("#year").selectOption("2010"); await page.locator("#make").selectOption("Toyota");
  await page.locator("#model:not([disabled])").waitFor();
  if (await page.locator("#modelTxt").isVisible()) await page.locator("#modelTxt").fill("Yaris"); else await page.locator("#model").selectOption("Yaris");
  await page.locator('#tiles [data-area="brakes"]').tap(); // a finger, straight from the typed model: the recall line must not steal the tap
  expect(await page.locator('#tiles [data-area="brakes"]').getAttribute("aria-pressed")).toBe("true");
}

describe("weak signal", () => {
  it("opens in airplane mode, takes a whole job, and has the text ready", async () => {
    const { phone, setSignal } = await newPhone(app.browser, { offlineMode: true });
    const first = await openApp(phone, app.url);
    await installed(first.page); await first.page.close();
    setSignal(false); await noSignal(phone);
    const { page, errors } = await openApp(phone, app.url);
    expect(await page.locator("#offline").innerText()).toContain("No signal. Keep going");
    await fillJob(page);
    await page.locator("#go").click();
    await page.locator("#sendbar").waitFor({ state: "visible" });
    await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    expect(await ownerText(page)).toContain("2010 Toyota Yaris");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("never says there are no recalls when it couldn't check, and checks again when the signal is back", async () => {
    const { phone, setSignal } = await newPhone(app.browser, { signal: false });
    const { page } = await openApp(phone, app.url);
    await page.locator("#year").selectOption("2010"); await page.locator("#make").selectOption("Toyota");
    await page.locator("#modelTxt").fill("Yaris"); await page.locator("#modelTxt").blur();
    await page.getByText("Recalls not checked").waitFor();
    await page.locator('#tiles [data-area="brakes"]').click(); await page.locator("#go").click();
    await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(await page.locator("#dx").textContent()).toContain("Not checked: couldn't reach NHTSA");
    expect(await page.locator("#dx").textContent()).not.toContain("None on file for this model");
    setSignal(true);
    await page.evaluate(() => dispatchEvent(new Event("online")));
    await page.waitForFunction(() => document.querySelector("#recalls")!.textContent!.includes("1 recall on record"));
    expect(await page.locator("#model").inputValue()).toBe("Yaris"); // the typed model now matches the real list
    await phone.close();
  });

  it("holds the job without calling Claude, even if the app is closed, and runs it once when the signal is back", async () => {
    const { phone, sent } = await phoneWithAi(app.browser, ANSWER, { offlineMode: true });
    const first = await openApp(phone, app.url);
    await installed(first.page); await fillJob(first.page);
    await noSignal(phone);
    await first.page.locator("#go").click();
    expect(await first.page.locator("#waitTxt").isVisible()).toBe(true);
    expect(await first.page.locator("#go").innerText()).toBe("Waiting for signal");
    await first.page.waitForTimeout(500); await first.page.close();
    const { page, errors } = await openApp(phone, app.url); // still no signal
    await page.locator("#waitTxt").waitFor({ state: "visible" });
    expect(sent).toHaveLength(0);
    await noSignal(phone, false);
    await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(await page.locator("#dx .top1").innerText()).toBe("Front pads worn out");
    expect(sent).toHaveLength(1);
    await page.reload(); await page.waitForTimeout(800);
    expect(sent).toHaveLength(1); // reopening doesn't pay for it twice
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("stops after three dropped calls, and Stop waiting cancels", async () => {
    const { phone } = await phoneWithAi(app.browser, ANSWER);
    let calls = 0;
    await phone.route(/api\.anthropic\.com/, (r) => { if (r.request().method() === "POST") calls++; return r.abort(); });
    const { page } = await openApp(phone, app.url);
    await fillJob(page);
    const retry = () => page.evaluate(() => dispatchEvent(new Event("online")));
    await page.locator("#go").click();
    for (const n of [1, 2]) {
      await page.locator("#waitTxt").waitFor({ state: "visible" });
      expect(calls).toBe(n);
      await retry();
      while (calls === n) await page.waitForTimeout(50);
    }
    await page.getByText("The signal keeps dropping").waitFor();
    expect(calls).toBe(3);
    await retry(); await page.waitForTimeout(300);
    expect(calls).toBe(3);
    await page.locator("#go").click();
    await page.locator("#waitTxt").waitFor({ state: "visible" });
    await page.locator("#stop").click();
    expect(await page.locator("#go").innerText()).toBe("Diagnose");
    await retry(); await page.waitForTimeout(300);
    expect(calls).toBe(4);
    await phone.close();
  });

  it("shows a new version on the next open, and keeps the old one whole if the new one only half arrives", async () => {
    const { phone } = await newPhone(app.browser, { offlineMode: true });
    const first = await openApp(phone, app.url);
    await installed(first.page); await first.page.close();
    const html = readFileSync("site/index.html", "utf8"), js = readFileSync("site/diagnosis.js", "utf8");
    app.publish("/index.html", html.replace("<title>Mechaniq</title>", "<title>Mechaniq two</title>").replace(/diagnosis\.js\?v=\w+/, "diagnosis.js?v=new"));
    app.publish("/diagnosis.js", null); // the new page arrives, its other half doesn't
    const half = await openApp(phone, app.url);
    expect(await half.page.title()).toBe("Mechaniq");
    expect(await half.page.locator("#tiles button").count()).toBe(12);
    await half.page.close();
    app.publish("/diagnosis.js", js);
    const next = await openApp(phone, app.url);
    expect(await next.page.title()).toBe("Mechaniq two");
    expect(await next.page.locator("#tiles button").count()).toBe(12);
    expect(next.errors).toEqual([]);
    await next.page.close();
    await noSignal(phone);
    const offline = await openApp(phone, app.url);
    expect(await offline.page.title()).toBe("Mechaniq two");
    expect(await offline.page.locator("#tiles button").count()).toBe(12);
    await phone.close();
  });

  it("opens from the phone within seconds when there is a connection that never answers", async () => {
    const { phone } = await newPhone(app.browser, { offlineMode: true });
    const first = await openApp(phone, app.url);
    await installed(first.page); await first.page.close();
    app.setServer("stuck");
    const t = Date.now();
    const { page } = await openApp(phone, app.url);
    expect(Date.now() - t).toBeLessThan(7000);
    expect(await page.locator("#tiles button").count()).toBe(12);
    await phone.close();
  });
});
