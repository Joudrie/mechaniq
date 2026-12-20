import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { newPhone, openApp, ownerText, phoneWithAi, reply, runExample, startApp, type App } from "./harness.js";

let app: App;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const cause = (title: string, price: number, laborHours: number) => ({ title, reason: "r", quickCheck: `Check for ${title.toLowerCase()}.`, videoQuery: "q", diagramQuery: "d", laborHours, parts: [{ name: title, qty: 1, priceLow: price, priceHigh: price }] });
const ANSWER = reply({ partsInPhoto: [], vinNote: null, problems: [{ problem: "Grinding", why: "w", confidence: "high", followUp: null, causes: [cause("Worn pads", 50, 1), cause("Seized caliper", 150, 2), cause("Bent shield", 10, 0.5)] }] });

async function answered() {
  const { phone, sent } = await phoneWithAi(app.browser, ANSWER);
  const { page, errors } = await openApp(phone, app.url);
  await page.locator("#year").selectOption("2010"); await page.locator("#make").selectOption("Toyota");
  await page.waitForFunction(() => [...(document.querySelector("#model") as HTMLSelectElement).options].some((o) => o.value === "Yaris"));
  await page.locator("#model").selectOption("Yaris");
  await page.locator('#tiles [data-area="brakes"]').click();
  await page.locator("#go").click();
  await page.locator("#sendbar").waitFor({ state: "visible" });
  return { phone, page, sent, errors };
}
const top = async (page: Page) => [(await page.locator("#dx .lbl").innerText()).replace(/\s+/g, " "), await page.locator("#dx .top1").innerText()];
const tap = (page: Page, name: string) => page.locator("#dx .verd").getByRole("button", { name, exact: true }).tap();
const textOf = (sent: { body: any }[], n: number): string => sent[n]!.body.messages[0].content.at(-1).text;

describe("tapping through the checks", () => {
  it("moves the next cause up with its own check and price, and can put one back", async () => {
    const { phone, page, errors } = await answered();
    expect(await top(page)).toEqual(["Most likely · High confidence", "Worn pads"]);
    await tap(page, "Not it");
    expect(await top(page)).toEqual(["Most likely now", "Seized caliper"]); // the old confidence was about the first cause
    expect(await page.locator("#dx .prob > .chk").innerText()).toBe("Check: Check for seized caliper.");
    expect(await page.locator("#sms").innerText()).toContain("$350.00"); // 150 + 2 hr x $100
    expect(await page.locator("#dxSay").innerText()).toBe("Worn pads ruled out. Now on top: Seized caliper.");
    expect(await ownerText(page)).toContain("Checked and ruled out: Worn pads");
    await page.locator("#dx .others summary").first().click();
    await page.getByRole("button", { name: "Put it back" }).click();
    expect((await top(page))[1]).toBe("Worn pads");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("locks in a confirmed cause and tells the owner it was checked", async () => {
    const { phone, page } = await answered();
    await tap(page, "Not it"); await tap(page, "That's it");
    expect(await top(page)).toEqual(["Confirmed by the check", "Seized caliper"]);
    const text = await ownerText(page);
    expect(text).toContain("Cause, confirmed by a check: Seized caliper");
    expect(text).toContain("Check done: Check for seized caliper.");
    expect(text).not.toContain("Also possible");
    await page.waitForTimeout(700); await page.reload(); await page.waitForTimeout(700);
    expect(await top(page)).toEqual(["Confirmed by the check", "Seized caliper"]);
    await phone.close();
  });

  it("keeps estimate edits when a cause is ruled out and put back", async () => {
    const { phone, page } = await answered();
    await page.locator("#estProbs summary").click(); await page.locator("[data-hours]").fill("3");
    expect(await page.locator("#sms").innerText()).toContain("$350.00");
    await tap(page, "Not it");
    await page.waitForTimeout(700); await page.reload(); await page.waitForTimeout(700); // also across a restart
    await page.locator("#dx .others summary").first().click();
    await page.getByRole("button", { name: "Put it back" }).click();
    expect(await page.locator("#dx .price").innerText()).toContain("3 hr labor");
    await phone.close();
  });

  it("won't text a dead end, and tells Claude what was ruled out on the next try", async () => {
    const { phone, page, sent } = await answered();
    for (let i = 0; i < 3; i++) await tap(page, "Not it");
    expect(await top(page)).toEqual(["Not found yet", "All 3 causes ruled out"]);
    expect(await page.locator("#dx .price").isVisible()).toBe(false);
    expect(await page.locator("#sms").innerText()).toBe("Add what you found");
    expect(await page.locator("#sms").getAttribute("href")).toBeNull();
    await page.locator("#sms").click();
    expect(await page.locator("#prob").isVisible()).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("prob");
    await page.locator("#prob").fill("Wheel bearing feels loose");
    expect(textOf(sent, 0)).not.toContain("Checks already done");
    await page.locator("#go").click();
    await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(textOf(sent, 1)).toContain("Checks already done on this car:\n- Worn pads: ruled out (Check for worn pads.)\n- Seized caliper: ruled out");
    await phone.close();
  });

  it("doesn't carry checks over to a different car", async () => {
    const { phone, page, sent } = await answered();
    await tap(page, "Not it");
    await page.locator("#edit").click(); await page.locator("#model").selectOption("Corolla"); await page.locator("#go").click();
    await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(textOf(sent, 1)).not.toContain("Checks already done");
    expect((await top(page))[1]).toBe("Worn pads");
    await phone.close();
  });

  it("handles two problems separately, and still labels samples", async () => {
    const { phone } = await newPhone(app.browser);
    const { page } = await openApp(phone, app.url);
    await runExample(page); await page.locator("#rNow").fill("120"); await page.locator("#rSave").click();
    const first = page.locator("#dx .prob").first(), second = page.locator("#dx .prob").nth(1);
    const before = await second.locator(".top1").innerText();
    for (let i = 0; i < 3; i++) await first.locator('.verd [data-v="no"]').tap();
    expect(await first.locator(".top1").innerText()).toBe("All 3 causes ruled out");
    expect(await second.locator(".top1").innerText()).toBe(before);
    const text = await ownerText(page); // the second problem can still go out
    expect(text.startsWith("SAMPLE, DO NOT QUOTE")).toBe(true);
    expect(text).toContain("Cause not found yet.");
    expect(text).toContain(`Sample cause: ${before}`);
    await phone.close();
  });
});
