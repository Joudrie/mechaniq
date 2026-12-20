import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BrowserContext, Page } from "playwright-core";
import { highlight, newPhone, openApp, runExample, savedJobs, savedShots, startApp, takePhoto, VIN, type App } from "./harness.js";

let app: App;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const day = (n: number) => Date.UTC(2026, 10, 1, 17) + n * 864e5;
const job = (id: string, n: number, car: string, cause: string, extra: Record<string, unknown> = {}, p: Record<string, unknown> = {}) => ({
  id, createdAt: day(n), car, vin: "", problem: "", codes: [], totals: { total: 100 }, text: "ESTIMATE " + id, ...extra,
  problems: [{ label: "Grinding", area: "brakes", confidence: "medium", causes: [cause], chosen: 0, chosenTitle: cause, ruledOut: [], lines: [{ name: "Part for " + cause, qty: 1, price: 5 }], hours: 1, ...p }],
});
/** A phone that already has jobs saved the way the app used to keep them. */
async function phoneWith(jobs: unknown[], hash = "#history"): Promise<{ phone: BrowserContext; page: Page; errors: string[] }> {
  const { phone } = await newPhone(app.browser);
  const seed = await phone.newPage(); await seed.goto(app.url + "rates.json");
  await seed.evaluate((l) => localStorage.setItem("mq.jobs", l), JSON.stringify(jobs)); await seed.close();
  return { phone, ...(await openApp(phone, app.url + hash)) };
}
const cars = (page: Page) => page.locator(".job .t").allInnerTexts();

describe("repair history", () => {
  it("moves every job already on the phone into history, past the old limit, and loses none", async () => {
    const old = Array.from({ length: 250 }, (_, i) => job("j" + i, i / 10, "2010 Toyota Yaris", "Cause " + i));
    const { phone, page, errors } = await phoneWith(old);
    expect((await savedJobs(page)).length).toBe(250);
    expect(await page.evaluate(() => localStorage.getItem("mq.jobs"))).toBeNull();
    expect(await page.locator(".job").count()).toBe(30);
    await page.getByRole("button", { name: "Show 220 older" }).tap();
    expect(await page.locator(".job").count()).toBe(250);
    await page.reload(); await page.waitForTimeout(400);
    expect((await savedJobs(page)).length).toBe(250);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("keeps working the old way if the phone won't open the history", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.addInitScript(() => { const real = indexedDB.open.bind(indexedDB); indexedDB.open = (n: string, v?: number) => { if (n === "mechaniq-history") throw new Error("no"); return real(n, v); }; });
    const seed = await phone.newPage(); await seed.goto(app.url + "rates.json"); await seed.evaluate((l) => localStorage.setItem("mq.jobs", l), JSON.stringify([job("a", 1, "2010 Toyota Yaris", "Pads")])); await seed.close();
    const { page, errors } = await openApp(phone, app.url + "#history");
    expect(await cars(page)).toEqual(["2010 Toyota Yaris"]);
    await page.locator("#addPast").tap(); await page.locator("#pCar").fill("2016 Ford F-150"); await page.locator("#pFix").fill("Battery"); await page.getByRole("button", { name: "Save repair" }).tap();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mq.jobs")!).length)).toBe(2);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("finds a repair by car, VIN, real cause or part, however it was typed", async () => {
    const { phone, page } = await phoneWith([
      job("a", 1, "2016 Ford F-150", "Dead battery"),
      job("b", 2, "2014 Honda Accord", "Worn pads", { vin: "1HGCM82633A004352" }, { outcome: { right: false, cause: "Seized caliper", hours: 2 } }),
      job("c", 3, "2010 Toyota Yaris", "Wheel bearing", {}, { outcome: { right: true, hours: 1.5 } }),
    ]);
    expect(await cars(page)).toEqual(["2010 Toyota Yaris", "2014 Honda Accord", "2016 Ford F-150"]);
    for (const [q, want] of [["f150", "2016 Ford F-150"], ["caliper", "2014 Honda Accord"], ["004352", "2014 Honda Accord"], ["part for wheel", "2010 Toyota Yaris"], ["ford battery", "2016 Ford F-150"]] as const) {
      await page.locator("#find").fill(q);
      expect(await cars(page), q).toEqual([want]);
    }
    expect(await page.locator("#histNote").innerText()).toBe("1 repair found");
    await page.locator("#find").fill("zzz");
    expect(await page.locator("#histNote").innerText()).toBe("No repairs found");
    await page.locator("#find").fill("");
    expect(await page.locator('.job[data-id="b"] .p').innerText()).toContain("Seized caliper"); // the real cause, not the wrong guess
    await page.getByRole("button", { name: "Not recorded yet (1)" }).tap();
    expect(await cars(page)).toEqual(["2016 Ford F-150"]);
    await phone.close();
  });

  it("takes a repair from before the app, and never counts it as the app being right", async () => {
    const { phone, page, errors } = await phoneWith([]);
    expect(await page.locator("#histNote").innerText()).toContain("Nothing here yet");
    expect(await page.locator("#histTools").isVisible()).toBe(false);
    await page.locator("#addPast").tap();
    const save = page.getByRole("button", { name: "Save repair" });
    await save.tap(); expect(await page.locator("#pErr").innerText()).toBe("Add the car.");
    await page.locator("#pCar").fill("2012 Subaru Outback");
    await save.tap(); expect(await page.locator("#pErr").innerText()).toBe("Add what fixed it.");
    await page.locator("#pFix").fill("Head gasket"); await page.locator("#pWrong").fill("Overheats on hills"); await page.locator("#pHours").fill("9.5");
    await page.locator("#pDate").fill("2025-03-04"); await page.locator("#pVin").fill("12345");
    await save.tap(); expect(await page.locator("#pErr").innerText()).toContain("17 letters and numbers");
    await page.locator("#pVin").fill("");
    await save.tap();
    expect(await page.locator("#pastForm").isVisible()).toBe(false);
    expect(await page.locator(".job .p").innerText()).toBe("Head gasket · Mar 4, 2025 · took 9.5 hr");
    expect(await page.locator("#score").isVisible()).toBe(false);
    expect(await page.locator(".job").getByText("was it right").count()).toBe(0);
    await page.reload(); await page.waitForTimeout(400);
    expect(await cars(page)).toEqual(["2012 Subaru Outback"]);
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("shows earlier repairs on this car and this model while a job is being written up", async () => {
    const { phone, page } = await phoneWith([
      job("same-vin", 1, "2010 Toyota Yaris", "Worn pads", { vin: VIN }, { outcome: { right: true, hours: 1.8 } }),
      job("same-model", 2, "2010 TOYOTA Yaris", "Bad battery"),
      job("sample", 3, "2010 Toyota Yaris", "Sample thing", { sample: true }),
      job("other", 4, "2016 Ford F-150", "Belt"),
    ], "#new");
    expect(await page.locator("#past").isVisible()).toBe(false);
    await page.locator("#example").click();
    await page.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).value === "Yaris");
    await page.getByText("2 past repairs on this model").waitFor();
    await page.locator("#vin").evaluate((el: HTMLInputElement, v) => { el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }, VIN);
    await page.getByText("1 past repair on this car, 1 past repair on this model").tap();
    const items = await page.locator("#past li").allInnerTexts();
    expect(items[0]!.replace(/\s+/g, " ")).toBe("Worn pads This car · Nov 2 · took 1.8 hr");
    expect(items[1]).toContain("Bad battery (not confirmed)");
    await page.locator("#go").click(); await page.locator("#sendbar").waitFor({ state: "visible" });
    expect(await page.locator("#dx details", { hasText: "past repair on this car" }).count()).toBe(1);
    await page.locator("#partsOnly").click(); await page.locator("#copy").click(); await page.waitForTimeout(200);
    expect(await page.locator("#dx details", { hasText: "past repair on this car" }).count()).toBe(1); // the job itself isn't its own history
    await phone.close();
  });

  it("keeps the marked photos with the job, through New job, until the job is deleted", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.grantPermissions(["clipboard-read", "clipboard-write"]);
    const { page, errors } = await openApp(phone, app.url);
    await runExample(page);
    await page.locator("#edit").click(); await takePhoto(page); await highlight(page); await page.locator("#back").click();
    await page.locator("#partsOnly").click(); await page.locator("#copy").click(); await page.waitForTimeout(500);
    const [saved] = await savedJobs(page);
    expect(await savedShots(page)).toEqual({ [saved.id]: 1 });
    await page.locator("#newJob").click(); await page.waitForTimeout(400);
    await page.locator('.tabs a[href="#history"]').click();
    await page.getByText("Show the estimate").tap();
    await page.locator(".shots img").waitFor();
    expect(await page.locator(".shots img").evaluate((i: HTMLImageElement) => i.decode().then(() => i.naturalWidth))).toBe(400);
    await page.getByRole("button", { name: "Delete" }).tap(); await page.getByRole("button", { name: "Tap again to delete" }).tap();
    await page.waitForTimeout(200);
    expect(await savedJobs(page)).toEqual([]);
    expect(await savedShots(page)).toEqual({});
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("saves a spreadsheet that opens cleanly and can't run a formula", async () => {
    const { phone, page } = await phoneWith([
      job("a", 1, "2016 Ford F-150", "Dead battery", { problem: '=HYPERLINK("http://x","hi")', miles: "88000" }),
      job("b", 2, "2014 Honda Accord", "Worn pads", { problem: 'He said "it grinds", then\nit stopped' }, { outcome: { right: false, cause: "Seized caliper", hours: 2 } }),
      job("s", 3, "2010 Toyota Yaris", "Sample", { sample: true }),
    ]);
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#saveCsv").tap()]);
    expect(file.suggestedFilename()).toMatch(/^Mechaniq repair history \d{4}-\d\d-\d\d\.csv$/);
    const rows = parse(await readFile((await file.path())!, "utf8"), { columns: true, bom: true }) as Record<string, string>[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ Date: "2026-11-03", Car: "2014 Honda Accord", "Customer's words": 'He said "it grinds", then\nit stopped', "App said": "Worn pads", "Right or wrong": "Wrong", "Real fix": "Seized caliper", "Real hours": "2" });
    expect(rows[1]!["Customer's words"]).toBe(`'=HYPERLINK("http://x","hi")`);
    await phone.close();
  });
});
