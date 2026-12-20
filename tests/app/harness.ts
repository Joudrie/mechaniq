import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

const SITE = fileURLToPath(new URL("../../site/", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png", ".webmanifest": "application/manifest+json" };

export type App = { browser: Browser; url: string; stop: () => Promise<void>; setServer: (up: boolean | "stuck") => void; publish: (path: string, body: string | null) => void };

/** `setServer(false)` is no signal at all, "stuck" is a connection that never answers. `publish` swaps one file for a new version, or for a failure when the body is null. */
export async function startApp(): Promise<App> {
  let up: boolean | "stuck" = true;
  const published = new Map<string, string | null>();
  const server: Server = createServer(async (req, res) => {
    if (up === "stuck") return;
    if (!up) return void req.socket.destroy();
    const path = normalize(new URL(req.url ?? "/", "http://x").pathname).replace(/\/$/, "/index.html");
    try {
      if (published.get(path) === null) return void req.socket.destroy();
      const body = published.get(path) ?? (await readFile(join(SITE, path)));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
  return {
    browser,
    setServer: (v) => void (up = v),
    publish: (path, body) => void published.set(path, body),
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    stop: async () => {
      await browser.close();
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
    },
  };
}

/** A fresh phone. NHTSA is answered here, so tests never touch the network. `signal: false` is a dead spot. */
export async function newPhone(browser: Browser, opts: { signal?: boolean; offlineMode?: boolean } = {}): Promise<{ phone: BrowserContext; setSignal: (on: boolean) => void }> {
  let on = opts.signal ?? true;
  const phone = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, serviceWorkers: opts.offlineMode ? "allow" : "block" });
  const json = (body: unknown) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  await phone.route(/^https:/, (route) => {
    const url = route.request().url();
    if (!on) return route.abort();
    if (url.includes("GetModelsForMakeYear")) return route.fulfill(json({ Results: [{ Model_Name: "Corolla" }, { Model_Name: "Yaris" }] }));
    if (url.includes("recallsByVehicle")) return route.fulfill(json({ results: [{ NHTSACampaignNumber: "10V999000", Component: "SERVICE BRAKES, HYDRAULIC", Summary: "Test recall." }] }));
    if (url.includes("complaintsByVehicle")) return route.fulfill(json({ results: [] }));
    return route.abort();
  });
  return { phone, setSignal: (v) => void (on = v) };
}

export async function openApp(phone: BrowserContext, url: string): Promise<{ page: Page; errors: string[] }> {
  const page = await phone.newPage();
  page.setDefaultTimeout(6000); // name the stuck step instead of timing out the whole test
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await page.waitForTimeout(400);
  return { page, errors };
}

export async function runExample(page: Page): Promise<void> {
  await page.locator("#example").click();
  await page.waitForFunction(() => (document.querySelector("#model") as HTMLSelectElement).value === "Yaris");
  await page.locator("#go").click();
  await page.locator("#estimate").waitFor({ state: "visible" });
}

export const ownerText = async (page: Page): Promise<string> => decodeURIComponent(((await page.locator("#sms").getAttribute("href")) ?? "").split("body=")[1] ?? "");

/** A 400 x 300 orange JPEG, made in the page so the repo holds no photo. */
export async function takePhoto(page: Page): Promise<void> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 400; c.height = 300;
    const x = c.getContext("2d")!;
    x.fillStyle = "#e07020"; x.fillRect(0, 0, 400, 300);
    return c.toDataURL("image/jpeg").split(",")[1]!;
  });
  await page.locator("#fLib").setInputFiles({ name: "brake.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") });
  await page.locator("#edWrap").waitFor({ state: "visible" });
}

export const VIN = "JTDBT923X71012345";
const NHTSA: [string, unknown][] = [
  ["DecodeVinValues", { Results: [{ ModelYear: "2010", Make: "TOYOTA", Model: "Yaris", DisplacementL: "1.5", EngineCylinders: "4" }] }],
  ["GetModelsForMakeYear", { Results: [{ Model_Name: "Corolla" }, { Model_Name: "Yaris" }] }],
  ["recallsByVehicle", { results: [{ NHTSACampaignNumber: "10V999000", Component: "SERVICE BRAKES, HYDRAULIC", Summary: "Test recall." }] }],
  ["complaintsByVehicle", { results: [
    { components: "SERVICE BRAKES", summary: "Pads  wore out early", dateComplaintFiled: "01/02/2011" },
    { components: "SERVICE BRAKES", summary: "Grinding at low speed", dateComplaintFiled: "03/04/2015" },
    { components: "AIR BAGS", summary: "Light stays on", dateComplaintFiled: "03/04/2016" },
  ] }],
];
export const nhtsa = (url: string) => NHTSA.find(([part]) => url.includes(part))?.[1];
/** A phone with AI on. Claude and NHTSA are stood in, and every request to Claude is kept in `sent`. */
export async function phoneWithAi(browser: Browser, reply: { status?: number; body: unknown }, opts: { offlineMode?: boolean } = {}) {
  const { phone } = await newPhone(browser, opts);
  const sent: { body: any; beta: string | undefined }[] = [];
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
  await phone.route(/nhtsa/, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(nhtsa(r.request().url()) ?? {}) }));
  await phone.route(/api\.anthropic\.com/, (r) => {
    if (r.request().method() !== "OPTIONS") sent.push({ body: r.request().postDataJSON(), beta: r.request().headers()["anthropic-beta"] });
    return r.fulfill({ status: reply.status ?? 200, contentType: "application/json", headers: cors, body: JSON.stringify(reply.body) });
  });
  await phone.addInitScript(() => { localStorage.setItem("mq.key", JSON.stringify("not-a-real-key")); localStorage.setItem("mq.rates", JSON.stringify({ laborRate: 100 })); });
  return { phone, sent };
}
export const reply = (answer: unknown) => ({ body: { stop_reason: "end_turn", usage: { input_tokens: 3000, output_tokens: 1500 }, content: [{ type: "text", text: JSON.stringify(answer) }] } });

/** Draws one stroke across the upper left of the photo. */
export const highlight = async (page: Page) => {
  await page.locator("#ed").scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  const b = (await page.locator("#ed").boundingBox())!;
  await page.mouse.move(b.x + 40, b.y + 40); await page.mouse.down(); await page.mouse.move(b.x + 160, b.y + 120, { steps: 6 }); await page.mouse.up();
};

/** Everything in the repair history on this phone, newest first, or the photos kept with one job. */
export const savedJobs = (page: Page): Promise<any[]> => page.evaluate(() => new Promise((ok, no) => {
  const q = indexedDB.open("mechaniq-history", 1);
  q.onerror = () => no(q.error);
  q.onsuccess = () => { const g = q.result.transaction("jobs").objectStore("jobs").getAll(); g.onsuccess = () => { q.result.close(); ok(g.result.sort((a: any, b: any) => b.createdAt - a.createdAt)); }; };
}));
export const savedShots = (page: Page): Promise<Record<string, number>> => page.evaluate(() => new Promise((ok) => {
  const q = indexedDB.open("mechaniq-history", 1);
  q.onsuccess = () => {
    const o = q.result.transaction("shots").objectStore("shots"), out: Record<string, number> = {}, c = o.openCursor();
    c.onsuccess = () => { const r = c.result; if (!r) { q.result.close(); return ok(out); } out[String(r.key)] = r.value.filter((x: any) => x.bytes.byteLength > 500).length; r.continue(); };
  };
}));
