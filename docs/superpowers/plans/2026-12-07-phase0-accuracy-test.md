# Phase 0: Diagnosis Accuracy Test Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure how often Claude names the right cause for real cars with a known fix, with and without photos, and what each diagnosis costs, so the owner can make the go/no-go call on v1.

**Architecture:** A command-line tool, not an app. Mechanics photograph ~20 cars whose fix is already known, circle the area with the phone's built-in markup tool, and note the car, symptom, codes and real fix. Each car becomes a folder. A script diagnoses each folder twice (with photos, and text only), saves the results, writes a grading sheet a person marks right or wrong, and a scorer prints pass/fail against the agreed bar. The car lookup, image preparation and diagnosis code under `src/` is written to be **kept for v1**; only `phase0/` is throwaway.

**Tech Stack:** Node 22, TypeScript (ESM), vitest, `@anthropic-ai/sdk`, `zod`, `sharp`, `csv-parse` / `csv-stringify`, `tsx` to run scripts.

**Spec:** `docs/superpowers/specs/2026-12-07-mechaniq-photo-to-estimate-design.md` (§5.1–5.4 diagnosis, §7 Phase 0, §8 data sources, §10 cost, §14 defaults).

**Scope:** Phase 0 only. The v1 app plan is written after the go/no-go, because the result decides whether photos diagnose or only name parts (spec §14.1) and which model is affordable (spec §10).

## Global Constraints

- Model: `claude-opus-5-5`, `output_config.effort: "high"`, `max_tokens: 16000`, non-streaming. Thinking left at its default (adaptive; it cannot be disabled on this model).
- Prices for cost math (per million tokens): input $4.00, output $20.00, cache read $0.20, cache write $5.00.
- Pass bar (spec §14.1): with-photos variant has the right cause in the top 3 for **≥ 80%** of graded cases **and zero** cases where confidence is `high` and the top cause is wrong.
- Projection for monthly cost (spec §10): 150 diagnoses/day × 22 working days.
- The real fix (`actualFix`) must never reach the AI.
- The AI never writes URLs: it returns a video search phrase and recall campaign numbers; v1 builds the links.
- Images sent to the API: JPEG, longest side ≤ 1568 px.
- No API key in code or the repo. The SDK reads `ANTHROPIC_API_KEY`; in a cloud session, the key is added as a network credential for `api.anthropic.com` and the variable holds a dummy value.
- Every script that calls the API skips cases that already have a saved result unless `--force` is passed (each call costs money).

## Review Focus

1. **The real fix leaking into the request:** a typo in the mapping would make the test meaningless. Pinned in Task 6 (`does not send actualFix`).
2. **iPhone HEIC photos and 12-megapixel photos:** HEIC is rejected with a message naming the file and the fix ("set Camera → Formats → Most Compatible, or export as JPEG"); a 4032×3024 JPEG is shrunk to 1568×1176. Pinned in Task 3.
3. **A bad or partial VIN** (16 characters, a letter O, or NHTSA can't decode it): rejected before any network call when malformed; when NHTSA can't decode it, the case's own year/make/model is used. Pinned in Tasks 1 and 6.
4. **Re-running the batch:** must not re-spend money on finished cases, and regenerating the grading sheet must keep marks already entered. Pinned in Tasks 6 and 7.
5. **The AI refuses or returns something unparseable:** that case is saved as `failed`, the batch continues, and scoring counts it as wrong. Pinned in Tasks 5 and 7.

---

## File Structure

```
package.json, tsconfig.json, vitest.config.ts, .gitignore
src/                              (kept for v1)
  vehicle/vin.ts                  VIN validation + NHTSA vPIC decode
  vehicle/recalls.ts              NHTSA recalls for year/make/model
  images/prepare.ts               resize/convert photos for the API
  diagnosis/schema.ts             zod schema for the AI's answer + input types
  diagnosis/prompt.ts             system prompt + user content builder
  diagnosis/cost.ts               usage → dollars
  diagnosis/diagnose.ts           one API call → DiagnosisResult
phase0/                           (throwaway)
  cases.ts                        load case folders, map to DiagnosisInput
  run.ts                          CLI: diagnose every case, both variants
  grading.ts                      build/merge the grading CSV
  score.ts                        scores + pass/fail
  sheet.ts, report.ts             CLI wrappers for grading.ts / score.ts
  README.md                       how mechanics collect a case
  cases/_example/case.json        template case
tests/                            mirrors src/ and phase0/
```

`phase0/cases/*` (except `_example`) and `phase0/results/` are git-ignored: they hold customer VINs and photos.

---

### Task 1: Project setup and VIN decode

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/vehicle/vin.ts`
- Test: `tests/vehicle/vin.test.ts`

**Interfaces:**
- Produces:
  - `type VehicleInfo = { year: number; make: string; model: string; engine: string | null }`
  - `isValidVin(vin: string): boolean`
  - `decodeVin(vin: string, fetchFn?: typeof fetch): Promise<VehicleInfo | null>` — throws `InvalidVinError` on a malformed VIN; returns `null` when NHTSA can't decode it.
  - `class InvalidVinError extends Error`

- [ ] **Step 1: Set up the project**

`package.json`: `"type": "module"`, scripts `test` (`vitest run`), `diagnose` (`tsx phase0/run.ts`), `sheet` (`tsx phase0/sheet.ts`), `report` (`tsx phase0/report.ts`). Dependencies as in the Tech Stack line. `tsconfig.json`: `strict`, `module`/`moduleResolution` `NodeNext`, `target` `ES2022`. `.gitignore`: `node_modules/`, `phase0/results/`, `phase0/cases/*`, `!phase0/cases/_example/`.

Run: `npm install && npx tsc --noEmit`
Expected: installs; no type errors.

- [ ] **Step 2: Write the failing tests**

```ts
test("accepts a real-format VIN", () => expect(isValidVin("JTDBT923X71012345")).toBe(true));
test("rejects 16 characters", () => expect(isValidVin("JTDBT923X7101234")).toBe(false));
test("rejects I, O, Q", () => expect(isValidVin("JTDBT923O71012345")).toBe(false));
test("lowercase and spaces are normalised", () => expect(isValidVin(" jtdbt923x71012345 ")).toBe(true));

test("malformed VIN throws before any fetch", async () => {
  const fetchFn = vi.fn();
  await expect(decodeVin("ABC", fetchFn)).rejects.toThrow(InvalidVinError);
  expect(fetchFn).not.toHaveBeenCalled();
});

test("decodes year/make/model/engine from vPIC", async () => {
  const fetchFn = fakeFetch({ Results: [{ ModelYear: "2010", Make: "TOYOTA", Model: "Yaris",
    DisplacementL: "1.5", EngineCylinders: "4", ErrorCode: "0" }] });
  expect(await decodeVin("JTDBT923X71012345", fetchFn)).toEqual(
    { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" });
  expect(fetchFn.mock.calls[0][0]).toBe(
    "https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/JTDBT923X71012345?format=json");
});

test("returns null when vPIC has no make or year", async () => {
  const fetchFn = fakeFetch({ Results: [{ ModelYear: "", Make: "", Model: "", ErrorCode: "8" }] });
  expect(await decodeVin("JTDBT923X71012345", fetchFn)).toBeNull();
});
```

`fakeFetch(body)` is a small helper in `tests/helpers.ts` returning a `vi.fn` that resolves to `{ ok: true, json: async () => body }`.

- [ ] **Step 3: Run the tests and confirm they fail**

Run: `npx vitest run tests/vehicle/vin.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 4: Implement `src/vehicle/vin.ts`**

Normalise with trim + uppercase; valid = 17 characters from `[A-HJ-NPR-Z0-9]`. `engine` is `"<DisplacementL>L <EngineCylinders>-cyl"` when both exist, else `null`.

- [ ] **Step 5: Run the tests and confirm they pass**

Run: `npx vitest run tests/vehicle/vin.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts .gitignore src/vehicle/vin.ts tests/
git commit -m "feat: project setup and VIN decode via NHTSA vPIC"
```

---

### Task 2: Recalls lookup

**Files:**
- Create: `src/vehicle/recalls.ts`
- Test: `tests/vehicle/recalls.test.ts`

**Interfaces:**
- Consumes: `VehicleInfo` (Task 1)
- Produces:
  - `type Recall = { campaign: string; component: string; summary: string }`
  - `fetchRecalls(v: Pick<VehicleInfo, "year" | "make" | "model">, fetchFn?: typeof fetch): Promise<Recall[]>` — never throws; on any network or HTTP failure returns `[]`.

- [ ] **Step 1: Write the failing tests**

```ts
test("maps NHTSA recall results", async () => {
  const fetchFn = fakeFetch({ results: [{ NHTSACampaignNumber: "10V017000",
    Component: "ACCELERATOR PEDAL", Summary: "Pedal may stick." }] });
  expect(await fetchRecalls({ year: 2010, make: "TOYOTA", model: "Yaris" }, fetchFn)).toEqual(
    [{ campaign: "10V017000", component: "ACCELERATOR PEDAL", summary: "Pedal may stick." }]);
  expect(fetchFn.mock.calls[0][0]).toBe(
    "https://api.nhtsa.gov/recalls/recallsByVehicle?make=TOYOTA&model=Yaris&modelYear=2010");
});
test("network failure gives an empty list", async () => {
  const fetchFn = vi.fn().mockRejectedValue(new Error("offline"));
  expect(await fetchRecalls({ year: 2010, make: "TOYOTA", model: "Yaris" }, fetchFn)).toEqual([]);
});
test("HTTP 500 gives an empty list", async () => { /* fetchFn resolves { ok: false, status: 500 } → [] */ });
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/vehicle`
Expected: FAIL on the new files.

- [ ] **Step 3: Implement `src/vehicle/recalls.ts`**

Build the query string with `URLSearchParams`.

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run tests/vehicle`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/vehicle tests/vehicle
git commit -m "feat: NHTSA recalls lookup"
```

---

### Task 3: Photo preparation

**Files:**
- Create: `src/images/prepare.ts`
- Test: `tests/images/prepare.test.ts` (fixtures generated in the test with `sharp`, not committed)

**Interfaces:**
- Produces:
  - `type PreparedImage = { mediaType: "image/jpeg"; data: string /* base64 */ }`
  - `prepareImage(filePath: string): Promise<PreparedImage>`
  - `class UnsupportedImageError extends Error`

- [ ] **Step 1: Write the failing tests**

```ts
test("shrinks a 4032x3024 photo to 1568 on the long side", async () => {
  const p = await writeTestJpeg(tmp, "big.jpg", 4032, 3024);
  const out = await prepareImage(p);
  const meta = await sharp(Buffer.from(out.data, "base64")).metadata();
  expect([meta.width, meta.height, meta.format]).toEqual([1568, 1176, "jpeg"]);
});
test("leaves a small photo's size alone", async () => { /* 800x600 → 800x600 */ });
test("converts PNG to JPEG", async () => { /* .png in → mediaType "image/jpeg", format jpeg */ });
test("rejects HEIC with a fix-it message", async () => {
  const p = path.join(tmp, "IMG_0001.HEIC"); await fs.writeFile(p, "x");
  await expect(prepareImage(p)).rejects.toThrow(/IMG_0001\.HEIC.*Most Compatible/);
});
test("applies EXIF rotation", async () => { /* portrait JPEG with orientation 6 → width < height after prepare */ });
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/images`
Expected: FAIL.

- [ ] **Step 3: Implement `src/images/prepare.ts`**

Reject `.heic`/`.heif` by extension before decoding. `sharp(file).rotate().resize({ width: 1568, height: 1568, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 })`. Message: `` `${basename} is HEIC. On iPhone set Settings → Camera → Formats → Most Compatible, or export the photo as JPEG.` ``

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run tests/images`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/images tests/images
git commit -m "feat: prepare photos for the API (resize, JPEG, reject HEIC)"
```

---

### Task 4: Diagnosis schema and prompt

**Files:**
- Create: `src/diagnosis/schema.ts`, `src/diagnosis/prompt.ts`
- Test: `tests/diagnosis/prompt.test.ts`

**Interfaces:**
- Consumes: `VehicleInfo`, `Recall`, `PreparedImage`
- Produces:
  - `type DiagnosisInput = { vehicle: VehicleInfo; mileage: number | null; symptom: string; codes: string[]; recalls: Recall[]; photos: PreparedImage[] }`
  - `DiagnosisSchema` (zod), and `type Diagnosis = z.infer<typeof DiagnosisSchema>`:
    ```ts
    {
      partsInPhoto: { name: string; observation: string }[];      // [] when no photos
      causes: { title: string; reason: string; quickCheck: string;
                source: "recall" | "ai_reasoning"; recallCampaign: string | null;
                videoQuery: string }[];                            // 1–3, most likely first
      confidence: "high" | "medium" | "low";
      followUp: string | null;                                     // what to check or photograph next
    }
    ```
  - `SYSTEM_PROMPT: string`
  - `buildUserContent(input: DiagnosisInput): Anthropic.ContentBlockParam[]`

- [ ] **Step 1: Write the failing tests**

```ts
const base: DiagnosisInput = { vehicle: { year: 2010, make: "TOYOTA", model: "Yaris", engine: "1.5L 4-cyl" },
  mileage: 142300, symptom: "grinding when braking", codes: ["C1241"], recalls: [], photos: [] };

test("photos come first, then one text block", () => {
  const c = buildUserContent({ ...base, photos: [img, img] });
  expect(c.map(b => b.type)).toEqual(["image", "image", "text"]);
});
test("text names car, mileage, symptom and codes", () => {
  const text = lastText(buildUserContent(base));
  for (const s of ["2010 TOYOTA Yaris", "1.5L 4-cyl", "142300", "grinding when braking", "C1241"])
    expect(text).toContain(s);
});
test("recalls are listed with campaign numbers", () => {
  const text = lastText(buildUserContent({ ...base, recalls: [{ campaign: "10V017000", component: "BRAKES", summary: "s" }] }));
  expect(text).toContain("10V017000");
});
test("says when there are no photos", () => expect(lastText(buildUserContent(base))).toMatch(/no photos/i));
test("mentions the hand-drawn circle when there are photos", () =>
  expect(lastText(buildUserContent({ ...base, photos: [img] }))).toMatch(/circle/i));
test("system prompt is stable (cacheable)", () => expect(SYSTEM_PROMPT).not.toMatch(/\d{4}-\d{2}-\d{2}/));
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/diagnosis/prompt.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `schema.ts` and `prompt.ts`**

`SYSTEM_PROMPT` must tell the model, in plain terms (spec §5.4):
- It's helping a mechanic at a repair shop find the likely cause; readers range from beginners to veterans; keep every field short.
- Photos may carry a hand-drawn circle marking the area of interest; name the parts in it and say what is visibly wrong, or that nothing visible looks wrong.
- Give 1–3 causes, most likely first, each with one concrete quick check that confirms or rules it out.
- Mark `source: "recall"` only when a listed recall matches, with its campaign number; otherwise `ai_reasoning`. Never write URLs; give `videoQuery` as a short search phrase.
- Use `high` confidence only when the evidence clearly points to one cause. When unsure, use `low` and put in `followUp` the photo, angle, code or check that would settle it. A confident wrong answer is worse than "not sure".
- Never claim to have read a repair manual.

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run tests/diagnosis/prompt.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/diagnosis/schema.ts src/diagnosis/prompt.ts tests/diagnosis/prompt.test.ts
git commit -m "feat: diagnosis schema and prompt"
```

---

### Task 5: The diagnosis call and its cost

**Files:**
- Create: `src/diagnosis/cost.ts`, `src/diagnosis/diagnose.ts`
- Test: `tests/diagnosis/cost.test.ts`, `tests/diagnosis/diagnose.test.ts`

**Interfaces:**
- Consumes: `DiagnosisInput`, `DiagnosisSchema`, `SYSTEM_PROMPT`, `buildUserContent`
- Produces:
  - `type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }`
  - `costUsd(usage: Usage): number`
  - `type DiagnosisResult = { status: "ok"; diagnosis: Diagnosis; costUsd: number; seconds: number } | { status: "failed"; reason: string; costUsd: number; seconds: number }`
  - `diagnose(input: DiagnosisInput, client: Anthropic): Promise<DiagnosisResult>`
  - `MODEL = "claude-opus-5-5"`

- [ ] **Step 1: Write the failing tests**

```ts
test("cost math", () => expect(costUsd({ input_tokens: 10_000, output_tokens: 2_000,
  cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 0 })).toBeCloseTo(0.04 + 0.04 + 0.20, 6));

test("sends the model, effort, system prompt and schema", async () => {
  const client = fakeClient({ parsed_output: sampleDiagnosis, stop_reason: "end_turn", usage: u });
  await diagnose(base, client);
  const req = client.messages.parse.mock.calls[0][0];
  expect(req.model).toBe("claude-opus-5-5");
  expect(req.output_config.effort).toBe("high");
  expect(req.max_tokens).toBe(16000);
  expect(req.system).toBe(SYSTEM_PROMPT);   // or a block array with this text + cache_control
});
test("ok result carries diagnosis and cost", async () => { /* status "ok", costUsd === costUsd(u) */ });
test("refusal → failed, not thrown", async () => {
  const r = await diagnose(base, fakeClient({ parsed_output: null, stop_reason: "refusal", usage: u }));
  expect(r).toMatchObject({ status: "failed", reason: expect.stringMatching(/refus/i) });
});
test("unparseable → failed", async () => { /* parsed_output null, stop_reason "end_turn" → failed */ });
test("max_tokens → failed", async () => { /* stop_reason "max_tokens" → failed */ });
test("API error → failed with the error message", async () => { /* parse rejects with Error("boom") → failed, reason contains "boom", costUsd 0 */ });
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/diagnosis`
Expected: FAIL on the new files.

- [ ] **Step 3: Implement `cost.ts` and `diagnose.ts`**

Use `client.messages.parse` with `output_config: { effort: "high", format: zodOutputFormat(DiagnosisSchema) }` (helper from `@anthropic-ai/sdk/helpers/zod`), and put `cache_control: { type: "ephemeral" }` on the system prompt so repeated runs reuse it. Check `stop_reason` before reading `parsed_output`. Time the call with `performance.now()`.

No refusal fallback in Phase 0: a refusal is recorded as `failed` and counted as wrong, which is what the test should measure. Revisit for v1.

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run tests/diagnosis`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/diagnosis tests/diagnosis
git commit -m "feat: diagnose() with structured output and cost tracking"
```

---

### Task 6: Test cases and the batch runner

**Files:**
- Create: `phase0/cases.ts`, `phase0/run.ts`, `phase0/cases/_example/case.json`
- Test: `tests/phase0/cases.test.ts`, `tests/phase0/run.test.ts`

**Interfaces:**
- Consumes: `decodeVin`, `fetchRecalls`, `prepareImage`, `diagnose`, `DiagnosisInput`, `DiagnosisResult`
- Produces:
  - `type TestCase = { id: string; dir: string; vin: string | null; year: number | null; make: string | null; model: string | null; mileage: number | null; symptom: string; codes: string[]; actualFix: string; photoFiles: string[] }`
  - `loadCase(dir: string): Promise<TestCase>` — reads `case.json`; photos are every `.jpg/.jpeg/.png/.heic/.heif` in the folder, sorted by name. Throws naming the folder if `symptom` or `actualFix` is missing, or if there's neither a VIN nor year+make+model.
  - `listCases(root: string): Promise<string[]>` — sub-folders except names starting with `_`.
  - `type Variant = "with-photos" | "no-photos"`
  - `toDiagnosisInput(c: TestCase, variant: Variant, deps: { decodeVin; fetchRecalls; prepareImage }): Promise<DiagnosisInput>`
  - `runAll(root: string, resultsDir: string, opts: { force: boolean }, deps): Promise<void>` — for each case and each variant (skip `with-photos` when a case has no photos), writes `resultsDir/<id>.<variant>.json` = `{ caseId, variant, actualFix, result: DiagnosisResult }`. Skips files that already exist unless `force`. One case failing to load is logged and skipped; the rest continue.

`case.json` template:
```json
{ "vin": "JTDBT923X71012345", "year": null, "make": null, "model": null, "mileage": 142300,
  "symptom": "Grinding noise from front when braking", "codes": [],
  "actualFix": "Front brake pads worn to backing plate; replaced pads and rotors" }
```

- [ ] **Step 1: Write the failing tests**

```ts
test("does not send actualFix", async () => {
  const c = { ...sampleCase, actualFix: "UNIQUE-FIX-MARKER" };
  const input = await toDiagnosisInput(c, "with-photos", fakeDeps);
  expect(JSON.stringify(buildUserContent(input))).not.toContain("UNIQUE-FIX-MARKER");
});
test("no-photos variant sends no images", async () => { /* input.photos.length === 0, prepareImage not called */ });
test("VIN decode wins over case fields", async () => { /* decodeVin returns Yaris → vehicle is Yaris */ });
test("undecodable VIN falls back to case year/make/model", async () => { /* decodeVin → null, case has 2010/TOYOTA/Yaris → used */ });
test("undecodable VIN and no year/make/model → throws naming the case", async () => { /* rejects /case-07/ */ });
test("loadCase rejects a folder with no actualFix", async () => { /* rejects naming the folder */ });
test("listCases skips _example", async () => { /* ["case-01","case-02"] */ });

test("runAll skips cases that already have results", async () => {
  // results/case-01.with-photos.json exists → diagnose called only for the other files
});
test("runAll --force re-runs everything", async () => { /* diagnose called for every case × variant */ });
test("one broken case doesn't stop the batch", async () => { /* case-02 has bad JSON → case-01 and case-03 still written */ });
test("case without photos only runs no-photos", async () => { /* only <id>.no-photos.json */ });
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/phase0`
Expected: FAIL.

- [ ] **Step 3: Implement `phase0/cases.ts` and `phase0/run.ts`**

`run.ts` is the CLI: `npm run diagnose -- [casesDir=phase0/cases] [--force]`, results in `phase0/results/`. It builds one `new Anthropic()` and the real deps, runs cases one at a time (no parallelism: 20 cases is fine and avoids rate limits), and prints one line per call: `case-01 with-photos ok $0.21 14.2s` or `... failed: <reason>`.

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run tests/phase0`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add phase0/cases.ts phase0/run.ts phase0/cases/_example tests/phase0
git commit -m "feat(phase0): load test cases and run the diagnosis batch"
```

---

### Task 7: Grading sheet and scoring

**Files:**
- Create: `phase0/grading.ts`, `phase0/score.ts`, `phase0/sheet.ts`, `phase0/report.ts`
- Test: `tests/phase0/grading.test.ts`, `tests/phase0/score.test.ts`

**Interfaces:**
- Consumes: result files from Task 6
- Produces:
  - `type GradingRow = { case_id: string; variant: Variant; actual_fix: string; status: "ok" | "failed"; confidence: string; cause_1: string; cause_2: string; cause_3: string; cost_usd: string; seconds: string; top1_correct: "" | "y" | "n"; top3_correct: "" | "y" | "n" }`
  - `buildRows(resultsDir: string): Promise<GradingRow[]>` — sorted by case_id, then variant.
  - `mergeMarks(fresh: GradingRow[], existing: GradingRow[]): GradingRow[]` — keeps `top1_correct`/`top3_correct` from `existing` by (case_id, variant).
  - `type VariantScore = { graded: number; top1Rate: number | null; top3Rate: number | null; highConfidenceWrong: number; failed: number; avgCostUsd: number | null; avgSeconds: number | null; projectedMonthlyUsd: number | null }`
  - `type Scores = { byVariant: Record<Variant, VariantScore>; pass: boolean; verdict: string }`
  - `scoreRows(rows: GradingRow[]): Scores`

- [ ] **Step 1: Write the failing tests**

```ts
test("regenerating keeps marks already entered", () => {
  const merged = mergeMarks([row("case-01", "with-photos")],
    [{ ...row("case-01", "with-photos"), top1_correct: "y", top3_correct: "y" }]);
  expect(merged[0]).toMatchObject({ top1_correct: "y", top3_correct: "y" });
});
test("failed result has empty causes and status failed", async () => { /* from a failed result file */ });

test("passes at exactly 80% top-3 and no high-confidence misses", () => {
  const rows = [...times(8, i => graded(i, "with-photos", "medium", "y", "y")),
                ...times(2, i => graded(i + 8, "with-photos", "low", "n", "n"))];
  const s = scoreRows(rows);
  expect(s.byVariant["with-photos"].top3Rate).toBe(0.8);
  expect(s.pass).toBe(true);
});
test("one high-confidence miss fails even at 90%", () => {
  const rows = [...times(9, i => graded(i, "with-photos", "medium", "y", "y")),
                graded(9, "with-photos", "high", "n", "y")];
  const s = scoreRows(rows);
  expect(s.byVariant["with-photos"].highConfidenceWrong).toBe(1);
  expect(s.pass).toBe(false);
});
test("failed results count as wrong", () => { /* 8 ok y/y + 2 failed (unmarked) → graded 10, top3Rate 0.8, failed 2 */ });
test("unmarked ok rows are not graded", () => { /* 5 marked + 5 blank → graded 5 */ });
test("nothing graded → no pass", () => {
  const s = scoreRows([row("case-01", "with-photos")]);
  expect(s.pass).toBe(false); expect(s.verdict).toMatch(/nothing graded/i);
});
test("monthly projection", () => { /* avgCostUsd 0.30 → projectedMonthlyUsd 990 (0.30 × 150 × 22) */ });
```

- [ ] **Step 2: Run and confirm they fail**

Run: `npx vitest run tests/phase0/grading.test.ts tests/phase0/score.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `grading.ts` and `score.ts`, plus the two CLIs**

Graded = `status === "failed"` (counted as n/n) or both marks filled. Rates over graded rows. Pass is judged on `with-photos` only. `verdict` is one line, e.g. `PASS: right cause in top 3 for 85% (17/20), no high-confidence misses` or `FAIL: 1 high-confidence miss`.

`npm run sheet` writes `phase0/results/grading.csv`, merging marks from an existing file. `npm run report` prints both variants side by side (top-1, top-3, high-confidence misses, failed, average cost, average seconds, monthly projection) and the verdict.

- [ ] **Step 4: Run and confirm they pass**

Run: `npx vitest run`
Expected: whole suite PASS.

- [ ] **Step 5: Commit**

```bash
git add phase0 tests/phase0
git commit -m "feat(phase0): grading sheet and pass/fail scoring"
```

---

### Task 8: Collection guide and a live check

**Files:**
- Create: `phase0/README.md`

- [ ] **Step 1: Write `phase0/README.md` for whoever collects the cases**

Plain language, one screen:
- Pick ~20 cars where the fix is already confirmed, with a mix: brakes, starting/charging, leaks, suspension, belts, engine codes, electrical.
- Per car, make a folder `case-01`, `case-02`, … with 1–3 photos and a filled-in copy of `_example/case.json`.
- Photos: flashlight on; circle the problem area in red using the phone's built-in Markup/Edit tool; iPhone set to Camera → Formats → Most Compatible (JPEG).
- Write the symptom the way the customer or mechanic first described it, **before** the fix was known. Put scanner codes if any were read.
- `actualFix` is what was actually wrong and replaced.
- Don't include customer names. VINs and photos stay off the shared repo (the folder is git-ignored).
- Then: `npm run diagnose`, `npm run sheet`, mark `top1_correct` / `top3_correct` with `y`/`n`, `npm run report`.

- [ ] **Step 2: Live check on one case (needs the API key)**

Make one real case folder from a photo of any engine bay with a known, visible fault (or the `_example` values plus one photo). In this cloud session, request the `api.anthropic.com` credential first, and set `ANTHROPIC_API_KEY` to a dummy value.

Run: `npm run diagnose -- phase0/cases && npm run sheet && npm run report`
Expected: one `ok` line per variant with a cost under $1 and time under 60s; `grading.csv` has 2 rows; the report prints `nothing graded yet`.

- [ ] **Step 3: Commit**

```bash
git add phase0/README.md
git commit -m "docs(phase0): how to collect and run test cases"
```

---

## After this plan

1. The shop collects ~20 cases (Task 8 guide), runs the batch, and marks the sheet.
2. Owner go/no-go from `npm run report` (spec §14.1):
   - **Pass:** v1 plan with photos diagnosing.
   - **Text-only passes, photos don't:** v1 plan with photos only naming parts.
   - **Both fail:** stop and rethink before building the app.
3. The cost line in the report sets the model choice for v1 (spec §10).
