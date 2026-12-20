# Accuracy test: how to collect a test car

The goal is to find out how often the AI names the right problem on cars where **we already know the answer**. About 20 cars is enough.

## 1. Pick the cars

Choose cars where the fix is already confirmed: the job is done, or the cause is certain. Get a mix:

- brakes
- won't start / charging
- leaks
- suspension and steering
- belts and hoses
- check-engine codes
- electrical

## 2. Photos (1–3 per car)

- Turn on the flashlight. Get as much light on the area as you can.
- Mark the problem area the way the app does: in the phone's Markup or Edit tool, pick the **highlighter**, make it **red** and thick, and draw over the area. The part should still show through.
- iPhone: set **Settings → Camera → Formats → Most Compatible** first, so photos save as JPEG. HEIC photos are refused.
- A car with no photos is still useful. It only gets the text-only test.

## 3. Notes

Make a folder per car, named `case-01`, `case-02`, and so on. Put the photos in it, plus a copy of [`cases/_example/case.json`](cases/_example/case.json) filled in:

| Field | What to write |
|---|---|
| `vin` | The VIN, or `null` |
| `year`, `make`, `model` | Only needed if there's no VIN or it won't decode, otherwise `null` |
| `mileage` | A number, or `null` |
| `tapped` | What you would tap in the app: the area and its symptoms, e.g. `[{"area": "brakes", "symptoms": ["Grinding"]}]`. `[]` if you would only describe it. Give one area per car |
| `when`, `where` | What you would tap for these, e.g. `["When braking"]` and `["Front left"]`, or `[]` |
| `symptom` | The problem the way it was **first** described, before anyone knew the fix. E.g. "Grinding noise from front when braking" |
| `codes` | Scanner codes, e.g. `["P0301"]`, or `[]` |
| `actualFix` | What was actually wrong and replaced. The AI never sees this. |

The words for `tapped`, `when` and `where` are the buttons in the app. A word the app doesn't have is refused, with the list of words that work (they live in [`site/diagnosis.js`](../site/diagnosis.js)).

Don't write customer names anywhere. The case folders stay off GitHub (they're git-ignored).

## 4. Run it

```bash
npm install
npm run diagnose      # each car with photos and text-only; skips cars already done
npm run sheet         # writes phase0/results/grading.csv
```

Open `phase0/results/grading.csv`. For each row, compare the AI's causes with `actual_fix` and fill in:

- `top1_correct`: `y` if `cause_1` is the real problem, otherwise `n`
- `top3_correct`: `y` if the real problem is anywhere in `cause_1`–`cause_3`, otherwise `n`

Each car is one problem, so the sheet grades the first problem in the answer. `also_listed` shows anything else the AI brought up.

Rows with `status` = `failed` count as wrong; leave them blank.

```bash
npm run report        # pass/fail, cost per diagnosis, monthly estimate
```

**Pass** = the right cause is in the top 3 for at least 80% of cars with photos, and the AI was never "high" confidence while wrong. Until every row with photos is marked, the report says **INCOMPLETE**, not pass or fail.

- **Re-running:** `npm run diagnose` only does new cars. `npm run diagnose -- --force` redoes everything, and each car costs money again.
- **If the AI instructions change:** the test asks the AI exactly what the phone app asks, because both load `site/diagnosis.js`. When that file changes what is asked, older answers stop counting. `npm run diagnose -- --redo` redoes only those, and each one costs money again.
- **Connection or key problems:** if the call to the AI fails (bad key, no internet, service busy), the run stops and saves nothing for that car. Fix the problem and run it again; it picks up where it stopped.
- **Your marks:** re-running `npm run sheet` keeps them, except on rows where the AI's answer has changed. Those are cleared and counted so you can mark them again. Saving the sheet from Excel is fine.

The diagnosis needs an Anthropic API key in `ANTHROPIC_API_KEY`.
