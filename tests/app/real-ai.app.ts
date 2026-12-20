import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCase, toDiagnosisInput } from "../../phase0/cases.js";
import { fetchComplaints } from "../../site/diagnosis.js";
import { requestFor } from "../../src/diagnosis/diagnose.js";
import { fetchRecalls } from "../../src/vehicle/recalls.js";
import { decodeVin } from "../../src/vehicle/vin.js";
import { newPhone, nhtsa, openApp, ownerText, phoneWithAi, reply, startApp, takePhoto, VIN } from "./harness.js";

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => { app = await startApp(); });
afterAll(async () => { await app.stop(); });

const ANSWER = {
  partsInPhoto: [{ name: "Brake pad", observation: "Worn to the backing plate" }],
  problems: [{ problem: "Front brakes grinding", why: "Grinding only when braking.", confidence: "high", followUp: null, causes: [
    { title: "Front pads worn out", reason: "Metal on metal.", quickCheck: "Look through the wheel for pad thickness.", videoQuery: "2010 Toyota Yaris front brake pads", diagramQuery: "2010 Toyota Yaris front brake diagram",
      parts: [{ name: "Front pad set", qty: 1, priceLow: 40, priceHigh: 60 }, { name: "Front rotor", qty: 2, priceLow: 45, priceHigh: 55 }], laborHours: 1.5 },
  ] }],
  vinNote: null,
};

describe("a real job, with Claude's reply stood in", () => {
  it("asks the AI exactly what the accuracy test asks, then runs through to the owner's text", async () => {
    const { phone, sent } = await phoneWithAi(app.browser, reply(ANSWER));
    const { page, errors } = await openApp(phone, app.url);
    await page.locator("#moreCar summary").click();
    await page.locator("#moreProb summary").click();
    await page.locator("#vin").fill(VIN);
    await page.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).value === "Yaris");
    await page.locator("#miles").fill("142300");
    await page.locator('#tiles [data-area="brakes"]').click();
    for (const word of ["Grinding", "When braking", "Front left"]) await page.locator(`.chip[data-v="${word}"]`).click();
    await page.locator("#prob").fill("Grinding noise from front when braking");
    await page.locator("#codes").fill("c1241");
    await takePhoto(page);
    await page.locator("#go").click();
    await page.locator("#estimate").waitFor({ state: "visible" });

    // the same car, written up as a test case
    const dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "mq-")), "case-01");
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, "case.json"), JSON.stringify({ vin: VIN, mileage: 142300, tapped: [{ area: "brakes", symptoms: ["Grinding"] }], when: ["When braking"], where: ["Front left"], symptom: "Grinding noise from front when braking", codes: ["C1241"], actualFix: "Pads" }));
    await fs.writeFile(path.join(dir, "1.jpg"), "x");
    const get = (async (url: string) => ({ ok: true, status: 200, json: async () => nhtsa(url) })) as unknown as typeof fetch;
    const input = await toDiagnosisInput(await loadCase(dir), "with-photos", {
      decodeVin: (v) => decodeVin(v, get), fetchRecalls: (v) => fetchRecalls(v, get), fetchComplaints: (v) => fetchComplaints(v, get),
      prepareImage: async () => ({ mediaType: "image/jpeg", data: "PHOTO" }),
    });
    expect(sent).toHaveLength(1);
    const fromPhone = sent[0]!.body;
    expect(fromPhone.messages[0].content[0].source.data.length).toBeGreaterThan(500); // a real photo went out
    fromPhone.messages[0].content[0].source.data = "PHOTO";
    expect(fromPhone).toEqual(JSON.parse(JSON.stringify(requestFor(input))));
    expect(sent[0]!.beta).toBe("server-side-fallback-2026-07-01");

    // and the answer reaches the owner
    expect(await page.locator("#dx").innerText()).toContain("Front pads worn out");
    const text = await ownerText(page);
    expect(text).toContain("Front pads worn out");
    expect(text).toContain("$300.00"); // 50 + 2 x 50 parts, 1.5 hr x $100
    expect(text).not.toContain("SAMPLE");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it.each([
    ["a refusal", { body: { stop_reason: "refusal", content: [] } }, "wouldn't answer"],
    ["a cut-off answer", { body: { stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] } }, "ran too long"],
    ["a garbled answer", { body: { stop_reason: "end_turn", content: [{ type: "text", text: "hello" }] } }, "garbled"],
    ["a bad key", { status: 401, body: { error: { message: "bad key" } } }, "key"],
  ])("says what happened after %s, and keeps the job", async (_name, r, message) => {
    const { phone } = await phoneWithAi(app.browser, r);
    const { page, errors } = await openApp(phone, app.url);
    await page.locator("#example").click();
    await page.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).value === "Yaris");
    await page.locator("#go").click();
    await page.locator("#goErr").waitFor({ state: "visible" });
    expect(await page.locator("#goErr").innerText()).toContain(message);
    expect(await page.locator("#make").inputValue()).toBe("Toyota");
    expect(errors).toEqual([]);
    await phone.close();
  });

  it("says so when the app only half loads", async () => {
    const { phone } = await newPhone(app.browser);
    await phone.route(/diagnosis\.js/, (r) => r.abort());
    const { page } = await openApp(phone, app.url);
    expect(await page.locator("#noLoad").isVisible()).toBe(true);
    await phone.close();
  });
});
