import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPhone, openApp, startApp } from "./harness.js";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const WAIT_ON_PEOPLE = ["page", "three"]; // the owners' page needs the video, "Fix the top 3" needs mechanics to watch

describe("the progress tree", () => {
  it("lets every other software step get done with no shop step ticked", async () => {
    const { phone } = await newPhone(app.browser);
    const { page, errors } = await openApp(phone, app.url + "plan/");
    await page.locator("#vList").click();
    for (let i = 0; i < 30; i++) {
      const next = await page.locator("#next .nx").first().evaluate((b) => ({ id: (b as HTMLElement).dataset.id!, kind: b.querySelector("small")!.textContent }));
      if (next.kind !== "Software") break;
      await page.locator(`#list [data-tick="${next.id}"]`).click();
    }
    const left = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("#list [data-tick]")].filter((t) => t.getAttribute("aria-checked") !== "true").map((t) => t.dataset.tick!));
    const software = ["labor", "samples", "keep", "brain", "short", "key", "photo", "login", "signal", "owner", "page", "fix", "tap", "history", "pdf", "three"];
    expect(software.filter((id) => left.includes(id))).toEqual(WAIT_ON_PEOPLE);
    expect(left).toContain("book");
    expect(errors).toEqual([]);
    await phone.close();
  });
});
