# Mechaniq: Photo-to-Estimate — Design

Date: 2026-12-07
Status: moved to planning on "continue planning", with the defaults in §14 standing in for unanswered questions

Notation: **[decided]** = said by the person commissioning this. **[proposed]** = my call, open to correction. **[builder]** = left to whoever plans and builds it.

---

## 1. Intent and why

A family-run auto repair business with roughly 50 people across several locations in different US states wants one phone tool every mechanic uses at the car. [decided]

The mechanic photographs the problem area, circles what they're looking at, and the app diagnoses the likely problem and produces a cost estimate. The estimate goes to the **owner**, who decides what the customer is actually charged. [decided]

Why:
- **Stop the walk back and forth** between the car and a computer in another room. Everything happens on the phone, at the car. [decided]
- **Consistent results across experience levels.** The newest 17-year-old and a 40-year-old veteran should reach the same diagnosis. This is *not* a teaching app; it's a speed-and-reliability tool for everyone. [decided]
- **Speed.** Ideal: car pulls in, and within ~5 minutes the shop knows the part, where to get it, the labor, and the total. **Accuracy beats speed** when they conflict. [decided]
- **Cut the repair-info subscription** (believed to be Mitchell 1 ProDemand, roughly $170–220/month, possibly per technician). The goal is to stop needing it, not integrate with it. [decided] Realistic expectation: run both side by side at first, and cancel once mechanics stop opening ProDemand. [proposed]

## 2. Users

| Who | What they do in the app |
|---|---|
| Mechanic (any skill level) | Identifies the car, describes the problem, takes and circles photos, works through the diagnosis, generates the estimate. |
| Owner | Sets pricing factors per location; reviews every estimate; prints the breakdown; decides the customer price. |

Customers **never** see or touch the app. [decided]

## 3. Goals, non-goals, anti-goals

**Goals (v1)**
1. Photo + car + symptom → diagnosis → estimate, on a phone, at the car.
2. The estimate is a printable breakdown for the owner, with every number showing its source.
3. Pricing factors saved per location and applied automatically.

**Non-goals (v1)**
- Anything customer-facing: no customer quotes, texts, payments or portal. [decided]
- Teaching or training content. [decided]
- Ordering parts from inside the app (v1 links to the part and supplier; ordering can come later). [proposed]
- Replacing full shop-management software (scheduling, invoicing, payroll). [proposed]
- Copying licensed factory repair manuals. Legally off the table. [proposed]

**Anti-goals: failure even if it "works"**
- **A confident wrong diagnosis.** New mechanics will trust the app. A wrong answer delivered confidently is worse than "not sure, take another photo."
- **Any price reaching a customer without the owner's review.** The app only *recommends*. The owner may use the number as-is, add $20, or change anything. [decided]
- **Slower than the current way.** If it takes longer than walking to the computer, nobody will use it.
- **Hidden guesses.** An estimated labor time shown as if it were official.

## 4. Constraints

- **Shop floor:** greasy hands, gloves, poor light under cars, weak signal or Wi-Fi in some bays. Big tap targets; voice input for describing problems. [proposed]
- **Phones:** unknown mix of iPhone and Android. Must work on both. [proposed]
- **Multiple states:** each location has its own labor rate, markup, fees and tax. [decided]
- **Licensed data:** official repair procedures, wiring diagrams and "book" labor times are licensed. We use free or licensable sources only (§8).
- **Running cost** must stay clearly below what the subscription costs, or the "cancel ProDemand" reason disappears (§10).

## 5. The flow

Mechanics can start at any step if they already know the earlier answers (e.g. jump straight to the estimate when the problem is obvious). [decided]

```
1. CAR            2. PROBLEM              3. PHOTO              4. DIAGNOSIS            5. ESTIMATE → OWNER
VIN scan/type     What's wrong?           Take photo            Part identified         Parts + supplier
→ year/make/      (type or speak)         Retake / Use photo    Top likely causes       Labor hrs × rate
  model/engine    Scanner codes           Circle area w/ thumb  Quick checks to tick    Fees, tax, total
                  (optional)              Flashlight tip        Confidence shown        → owner's queue
                                          More photos allowed   Asks follow-ups         → printable PDF
```

### 5.1 Car
- Scan the VIN with the camera (barcode or text), or type it. Decode it with the free NHTSA vPIC service to get year, make, model and engine. [proposed]
- Fallback: pick year, make and model by hand.
- Mileage field (optional). It matters for wear items.

### 5.2 Problem
- Free text or voice: "grinding when braking", "won't start, clicks".
- **OBD-II scanner codes** (e.g. P0301), optional but strongly encouraged. For anything inside the engine or electrical, a code is a much stronger clue than a photo. [proposed; the biggest addition to the original concept]

### 5.3 Photo
- Native camera screen → **Retake / Use photo**. [decided]
- Overlay tip: "Use your flashlight. Get as much light as you can." [decided]
- After "Use photo": "Use your thumb to circle the area." Freehand circle drawn over the photo. [decided]
- Several photos per job allowed (different angles, underneath). [proposed]
- Photos are optional: the flow works from car + problem alone. [decided]

### 5.4 Diagnosis
Output, in this order:
1. **What's in the photo:** names the circled part(s) and describes what's visibly wrong, if anything (leak, wear, crack, corrosion, loose or burnt wire).
2. **Top likely causes, ranked**: usually 3. Each one has:
   - one-line reason it's on the list
   - a **quick check** the mechanic can tick off ("Measure battery voltage: below 12.4V?"), so the list narrows as checks are done [decided: checklist that narrows]
   - links: recall or service bulletin if one matches, a video, a reference page [decided: link resources, don't invent advice]
3. **Confidence: high, medium or low**, always visible.

Behavior rules:
- **Low confidence → ask before answering**: request another angle, more light, a code, or one quick check. Never fill a gap with a confident guess. [proposed; follows from "accuracy over speed"]
- **Shows sources.** Where a cause comes from a recall or bulletin, say so and link it. Where it's the AI's own reasoning, say that too. [decided: "according to the manual…" style; manuals limited to what's free]
- Mechanic confirms a final diagnosis (or types a different one) before moving to the estimate. [proposed]
- Explanations stay short; no teaching layer. [decided]

### 5.5 Estimate
Built from the confirmed diagnosis:

| Line | Source | Shown as |
|---|---|---|
| Parts | PartsTech real price and stock if available; otherwise AI price range | supplier name + price, or "est. range" |
| Labor hours | labor-time source (§8); otherwise AI estimate | hours + "source: X" or "estimate" |
| Labor rate | location factor | $/hr |
| Parts markup, shop supplies fee, tax | location factors | % and $ |
| Total | calculated | — |

Every line shows where its number came from. [proposed]

The mechanic can edit lines (swap a part, change quantity) before sending. [proposed]

### 5.6 Owner review and printout
- Every estimate lands in the **owner's queue** (phone or computer), filterable by location. [proposed]
- The owner can adjust any line or the total, add a note, and mark it **Reviewed**. Only after that does anyone quote the customer. Enforcing this inside the app is optional; the hard rule is that the app never shows a "customer price". [decided: owner reviews before any customer hears a price]
- **Printable PDF** breakdown: car, VIN, mechanic, diagnosis + confidence, photos, parts with sources, labor math, fees, tax, total, and the owner's adjusted total if changed. [decided: printout for the owner]

Sketch:
```
ESTIMATE BREAKDOWN · Concord, NH · Dec 7, 2026
2010 Toyota Yaris · VIN …4821 · 142,300 mi · Mechanic: Jake
Diagnosis: worn front brake pads, scored rotors   (confidence: high)
Photos: 2 attached

PARTS                     Where               Cost
Front pad set             NAPA, in stock     $42.10
Rotors x2                 O'Reilly           $96.40
Markup 30%                                   $41.55
LABOR  1.6 hr (estimate) × $120/hr (NH)    $192.00
Shop supplies 5%                             $18.60
Tax (NH: none)                                $0.00
                              RECOMMENDED  $390.65
                              OWNER TOTAL  ________
```

### 5.7 Locations and pricing factors
Per location, set by the owner [decided: save factors per location]:
- labor rate ($/hr)
- parts markup (%)
- shop supplies fee (% or flat, with a cap)
- sales tax on parts and on labor (separate, since states differ)
- optional adjustment the owner can toggle (e.g. "busy week +10%"). [proposed; reflects the owner's point that labor cost depends on staffing]

Pricing details [proposed, builder may settle]:
- Markup is stored as **tiers by part cost** (e.g. under $50: 60%, $50–200: 40%, over $200: 25%). A single flat markup is just one tier. This costs little up front and avoids a rebuild if the shop uses tiers.
- Shop supplies is charged on parts (after markup) + labor, with an optional cap.
- Whether shop supplies and the owner adjustment are taxed is a per-location switch.
- When a part only has an AI price range, the total uses the **middle of the range**, shows the range next to it, and marks the line "estimate".

Each mechanic belongs to one location; their estimates use that location's factors automatically.

## 6. Learning over time [proposed]

After the repair, the mechanic (or owner) records **what the fix actually was** and **how long it actually took**. This:
- measures how accurate the diagnosis really is, per type of problem
- builds the shop's **own labor times**, which eventually replace estimates and "book" times. This is the long-term path to not needing ProDemand.

v1 only needs the two fields and a simple report. Using the history to improve diagnoses comes later.

## 7. Approaches

**Phase 0: accuracy test (throwaway, 1–2 days).** [proposed, strongly recommended]
A bare page: upload photos + car + symptom + code → AI diagnosis. Mechanics run ~20 cars **where the fix is already known**, and we score how often the top cause is right and how often the right one is in the top 3. This decides whether photo diagnosis is good enough to build the product around. Pass mark to agree with the owner before testing (suggestion: right cause in the top 3 at least 80% of the time; never "high confidence" and wrong).

**Building v1: two real options**

| | A. Phone web app (recommended) | B. App store app |
|---|---|---|
| How it's installed | Open a link, "Add to Home Screen" | iPhone App Store / Google Play |
| Works on | iPhone + Android, one codebase | Both, with more setup |
| Updates | Instant | Store review each release |
| Camera + thumb circling | Works well in modern browsers | Slightly more control |
| No signal at all | Weaker (can queue uploads) | Better |
| Cost / overhead | Lowest | $99/yr Apple fee, store accounts |

Recommendation: **A**. Fastest to get into mechanics' hands, works on whatever phones they have, and nothing in the flow needs app-store-only features. If weak signal turns out to be a real problem in testing, A can be wrapped into a store app later without a rewrite.

Dropped: no-code app builders (can't do photo circling and an AI diagnosis pipeline well); integrating with ProDemand (the owner wants to cancel it).

**Status:** I recommended Phase 0 then A. The person said "continue planning", which I took as going along with it; to confirm when approving this doc.

## 8. Data sources

| Need | Source | Cost | Status |
|---|---|---|---|
| VIN decode | NHTSA vPIC | Free | Public, no key |
| Recalls | NHTSA recalls API | Free | Public |
| Service bulletins / complaints | NHTSA data | Free | Public |
| Part identification and diagnosis from photos | Claude (vision) | Per use (§10) | Anthropic API key needed |
| Parts prices, stock, suppliers | PartsTech | Reported free for shops and for its API | **Needs PartsTech to approve developer access** |
| Labor times | Open Labor Project (free tier), CarMD (free to a limit), MOTOR (paid, licensed) | Free → paid | **Quality unverified; test in Phase 0/1** |
| Labor times (fallback) | AI estimate, then the shop's own history (§6) | — | Always available, clearly marked |
| Videos | YouTube search links | Free | Links only; no API needed for v1 |

Factory repair manuals are **not** a source (licensed). Owner's manuals that carmakers publish free can be linked where found.

## 9. Technical shape [proposed]

- **Front end:** installable phone web app (TypeScript + React).
- **Back end and storage:** Supabase: logins, locations, jobs, photos, estimates (already connected to this workspace).
- **AI:** Claude API with vision, current Opus model by default; called from the server only, never from the phone directly (keeps the API key private).
- **PDF:** generated on the server from the estimate.
- **Roles:** mechanic, owner. Mechanics see their location's jobs; owners see all.

Main records: Location (factors) · User (role, location) · Job (car, problem, codes, mileage, status) · Photo (image, circle shape) · Diagnosis (causes, checks, confidence, sources) · Estimate (lines with source, totals, owner adjustment, reviewed) · Outcome (actual fix, actual hours).

## 10. Running cost [proposed; to be measured in Phase 0]

Rough estimate per diagnosis with the current Opus model ($4 per million input tokens, $20 per million output): 2–3 photos plus text and one or two follow-up rounds ≈ **$0.20–0.50**.

At ~150 diagnoses a day across all locations (a guess; real volume unknown) ≈ 3,300 a month ≈ **$650–1,650/month**. That can be in the same range as ProDemand, so Phase 0 must measure real cost per diagnosis. Levers if it's too high: cheaper model for the first pass, smaller photos, caching the fixed instructions. Picking a cheaper model is the owner's call, weighed against accuracy.

Other costs: Supabase (free tier to start, then ~$25/month), hosting (free tier to start).

## 11. Risks

| Risk | Mitigation |
|---|---|
| Photo diagnosis not accurate enough | Phase 0 test before building; codes + symptoms as input; confidence shown; ask before guessing |
| Confident wrong answer trusted by a new mechanic | Confidence always visible; low confidence forces a follow-up; owner reviews every estimate |
| PartsTech doesn't approve access | AI price ranges + supplier search links; apply early |
| Free labor times poor | Mark as estimate; build own history (§6); MOTOR as paid fallback |
| AI cost too high | Measure in Phase 0; cost levers in §10 |
| Mechanics don't adopt it | Must be faster than walking to the computer; test with 2–3 mechanics at one location first |
| Weak signal in bays | Queue photos and send when connected; option B later if needed |

## 12. Rollout [proposed]

1. Phase 0 accuracy test → go / no-go with the owner.
2. v1 at **one location** with 2–3 mechanics and the owner.
3. Fix what they hit; add the remaining locations.
4. Run alongside ProDemand; track how often mechanics still open it.
5. Decide on cancelling ProDemand.

## 12a. Visual design [decided]

Every screen follows `docs/design/ui-principles.md`, which is built on the owner's anti-vibe-coded reference (`docs/design/anti-vibe-coded-reference.md`). A design pass with mockups comes before the first v1 screen. Phase 0 has no screens.

## 13. Left to the builder

- Framework details, hosting provider, PDF library.
- Exact AI prompts and response format.
- Image size and compression.
- Screen layouts beyond the sketches here, within the rules in `docs/design/ui-principles.md`.
- How the circle is stored and passed to the AI (e.g. drawn onto a copy of the photo).

## 14. Defaults in place of unanswered questions [proposed]

The person said "continue planning" without answering the questions below, so these defaults stand until overridden:

1. **Phase 0, then option A.** If photo diagnosis misses the bar, v1 still goes ahead on car + problem + codes, with photos used only to *name the part*, not to diagnose. Pass mark: the right cause is in the top 3 at least 80% of the time, and "high confidence" is never wrong.
2. **Reviewers:** a "reviewer" permission the owner can give per location (owner has it everywhere by default). This covers both "one owner reviews everything" and "a manager per location" without a rebuild. v1 alerts: a badge count on the queue plus an optional email per new estimate; phone push alerts later.
3. **Phones:** mechanics' own phones, staying logged in. Photos are stored in the app, not in the phone's camera roll.
4. **Language:** English only in v1. All screen text is kept in one place so Spanish can be added without reworking screens.
5. **ProDemand cost and AI budget:** unknown. The app records real cost per diagnosis from day one, and the owner sees it in a monthly summary.
6. **What ProDemand is used for:** unknown. v1 covers diagnosis, parts and labor. Specs lookup (torque, fluids) is a candidate for v1.1 once we know.
7. **PartsTech:** v1 works without it (AI price ranges + supplier links). PartsTech is built as a plug-in that switches on once access is approved.

## 15. Open questions (original list)

For the person commissioning this:
1. Confirm Phase 0 then option A. If photo diagnosis misses the bar, does v1 still go ahead on car + problem + codes alone? And agree the pass mark.
2. Who reviews estimates: one owner for every location, or a manager or service writer at each location? How fast must reviews happen?
3. Do mechanics use their own phones, or shared shop phones or tablets?
4. Does anyone need the app in Spanish or another language?

For the owner (may need checking):
5. What does the shop pay for ProDemand per month, and is it bundled with the shop's invoicing software? What would be a comfortable monthly spend on AI and data?
6. What do mechanics actually open ProDemand for: wiring diagrams, torque and fluid specs, procedures, labor times, parts? Whatever they use it for most has to be covered before it can be cancelled.
7. Do the locations already use PartsTech, and which parts suppliers does each location buy from?
