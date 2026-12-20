import { describe, expect, test } from "vitest";
import { estimatePdf, pdfName, widthOf, wrap } from "../../site/pdf.js";

const photo = { bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]), w: 750, h: 1000 };
const problem = (title: string, extra = {}) => ({ label: "Brakes: Grinding", confidence: "high", chosen: 0, chosenTitle: title, causes: [title, "Seized caliper"], confirmed: false, check: "", ruledOut: [], recall: null,
  lines: [{ name: "Front pad set", qty: 1, price: 50, src: "AI estimate ($40.00–$60.00)" }, { name: "Front rotor", qty: 2, price: 52.5, src: "Entered" }], hours: 1.6, ...extra });
const job = (extra = {}) => ({ createdAt: Date.UTC(2026, 11, 20, 17), car: "2010 Toyota Yaris", engine: "1.5L 4-cyl", miles: "142300", vin: "JTDBT923X71012345", mechanic: "Jake", location: "Concord", state: "NH", problem: "Grinding when braking", when: ["Cold start"], where: ["Front left"], codes: ["C1241"],
  problems: [problem("Worn pads")], rates: { laborRate: 120, markupPct: 30, suppliesPct: 5 }, totals: { hours: 1.6, parts: 155, markup: 46.5, labor: 192, supplies: 19.68, tax: 0, total: 413.18 }, ...extra });
const raw = (b: Uint8Array) => Buffer.from(b).toString("latin1");
/** The words on the page, in the order they were drawn. */
const words = (b: Uint8Array) => [...raw(b).matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1]!.replace(/\\(.)/g, "$1"));
const pages = (b: Uint8Array) => Number(/\/Count (\d+)/.exec(raw(b))![1]);

describe("the file", () => {
  test("has a table of contents that points at the right places, so strict readers open it", () => {
    const s = raw(estimatePdf(job(), [photo, photo]));
    const start = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(start, start + 4)).toBe("xref");
    const offsets = [...s.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((at, i) => expect(s.slice(at, at + 8)).toContain(`${i + 1} 0 obj`));
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.endsWith("%%EOF\n")).toBe(true);
    for (const m of s.matchAll(/\/Length (\d+) >>\nstream\n/g)) expect(s.slice(m.index! + m[0].length + Number(m[1]), m.index! + m[0].length + Number(m[1]) + 10)).toBe("\nendstream");
  });

  test("survives quotes, slashes, emoji and other alphabets", () => {
    const w = words(estimatePdf(job({ problem: "He said \\ (it’s “bad”) 🙂 日本 é" })));
    const line = w.find((x) => x.startsWith("Customer says"))!;
    expect(line).toContain("\\ (it");
    expect(line).toContain("? ?? \xe9");
  });

  test("a file name is safe to save anywhere", () => expect(pdfName({ car: "2016 Ford F-150 / 4x4?" })).toBe("2016 Ford F-150  4x4 estimate.pdf"));
});

describe("the page", () => {
  test("fits a normal job with three photos on one page, and two problems too", () => {
    expect(pages(estimatePdf(job(), [photo, photo, photo]))).toBe(1);
    expect(pages(estimatePdf(job({ problems: [problem("Worn pads"), problem("Valve cover gasket")] }), [photo]))).toBe(1);
  });

  test("shows the car, the cause, each line and the same total as the text", () => {
    const w = words(estimatePdf(job()));
    for (const x of ["2010 Toyota Yaris", "Worn pads", "Front pad set", "$105.00", "Labor, 1.6 hr", "$120.00/hr", "$192.00", "Parts markup, 30%", "$46.50", "Reviewed by"]) expect(w, x).toContain(x);
    expect(w.filter((x) => x === "$413.18")).toHaveLength(2);
    expect(w).toContain("Likely cause, high confidence. Not confirmed by a check yet.");
    expect(w.join(" ")).toContain("142,300 mi");
  });

  test("says what was confirmed, ruled out, recalled or never found", () => {
    const a = words(estimatePdf(job({ problems: [problem("Worn pads", { confirmed: true, check: "Under 3 mm", ruledOut: ["Seized caliper"], recall: "10V999000 Brakes" })] }))).join(" ");
    expect(a).toContain("Confirmed by a check: Under 3 mm");
    expect(a).toContain("Checked and ruled out: Seized caliper");
    expect(a).toContain("Open recall on file for this model: 10V999000 Brakes. Check the VIN.");
    const b = words(estimatePdf(job({ problems: [problem("Not found yet", { chosen: -1, lines: [], hours: 0 })] })));
    expect(b).toContain("Cause not found yet");
    expect(b).toContain("No parts");
  });

  test("can't be mistaken for a real quote when it is a sample or has no labor price", () => {
    const s = words(estimatePdf(job({ sample: true })));
    expect(s.some((x) => x.startsWith("SAMPLE, DO NOT QUOTE"))).toBe(true);
    expect(s).not.toContain("Recommended");
    const p = words(estimatePdf(job({ partsOnly: true })));
    expect(p.filter((x) => x === "Parts only, no labor")).toHaveLength(2);
    expect(p).toContain("Not priced");
    expect(p).not.toContain("Recommended");
  });

  test("a huge job runs on to numbered pages instead of off the edge", () => {
    const b = estimatePdf(job({ problem: "word ".repeat(200), problems: Array.from({ length: 5 }, (_, i) => problem("Cause " + i, { lines: Array.from({ length: 8 }, (_, k) => ({ name: "A long part name that needs two lines to fit in its column, number " + k, qty: 1, price: 1234.5, src: "x" })) })) }), [photo]);
    expect(pages(b)).toBeGreaterThan(2);
    expect(words(b)).toContain(`Page ${pages(b)} of ${pages(b)}`);
    for (const m of raw(b).matchAll(/1 0 0 1 ([\d.-]+) ([\d.-]+) Tm/g)) { expect(Number(m[2])).toBeGreaterThanOrEqual(28); expect(Number(m[1])).toBeGreaterThanOrEqual(40); }
  });

  test("old saved jobs without the newer fields still print", () => {
    const { rates, ...old } = job({ problems: [{ label: "Brakes", chosenTitle: "Worn pads", lines: [], hours: 1 }] });
    expect(words(estimatePdf(old))).toContain("Worn pads");
  });
});

test("text is measured with the font's real widths, and long words break", () => {
  expect(widthOf("Hello", 10)).toBeCloseTo((722 + 556 + 222 + 222 + 556) / 100, 5);
  expect(wrap("one two three", 10, false, widthOf("one two", 10))).toEqual(["one two", "three"]);
  for (const l of wrap("x".repeat(300), 10, false, 100)) expect(widthOf(l, 10)).toBeLessThanOrEqual(100);
});
