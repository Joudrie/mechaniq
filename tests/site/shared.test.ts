import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { fetchComplaints } from "../../site/diagnosis.js";
import { fakeFetch } from "../helpers.js";

const html = readFileSync("site/index.html", "utf8");

test.each(["diagnosis.js", "pdf.js"])("index.html asks for this exact %s, so a phone never mixes an old one with a new page", (file) => {
  const version = createHash("sha256").update(readFileSync(`site/${file}`)).digest("hex").slice(0, 8);
  expect(html).toContain(`from './${file}?v=${version}'`);
});

test("the app keeps no AI instructions, model name or answer format of its own", () => {
  expect(html).not.toMatch(/You help mechanics at an auto repair shop/);
  expect(html).not.toMatch(/claude-(opus|sonnet|haiku|fable)-/);
  expect(html).not.toMatch(/json_schema|max_tokens:/);
});

test("complaints come newest first, and null means NHTSA couldn't be reached", async () => {
  const car = { year: 2010, make: "Toyota", model: "Yaris" };
  const body = { results: [{ components: "BRAKES", summary: "old  one", dateComplaintFiled: "01/02/2011" }, { components: "BRAKES", summary: "new one", dateComplaintFiled: "03/04/2015" }, { summary: "" }] };
  expect(await fetchComplaints(car, fakeFetch(body))).toEqual({
    car: "2010 Toyota Yaris",
    list: [{ comp: "BRAKES", text: "new one", date: "03/04/2015" }, { comp: "BRAKES", text: "old one", date: "01/02/2011" }],
  });
  expect(await fetchComplaints(car, (async () => { throw new Error("offline"); }) as unknown as typeof fetch)).toBeNull();
});
