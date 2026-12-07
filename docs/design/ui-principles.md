# Mechaniq UI Principles

Applies to every screen we build. It's based on the owner's anti-vibe-coded reference (`anti-vibe-coded-reference.md`), adapted to who uses this app and where: mechanics on their phones in a shop bay, and an owner reviewing estimates.

**Status:** rules marked **[rule]** apply now. Choices marked **[proposed]** get settled in the design pass before the first screen is built, using mockups the owner reacts to.

## Who and where this is designed for

- **Hands:** dirty or gloved, often holding a flashlight. One thumb free.
- **Light:** dim under a car, bright glare by an open bay door.
- **Attention:** half on the car. The screen has to be read in a glance.
- **Network:** spotty in some bays.
- **Feel:** a solid shop tool, like a good torque wrench. Plain, exact, trustworthy. It shouldn't look like a startup landing page.

## Rules

### Layout and spacing
- **[rule]** 8-point spacing scale: 4, 8, 16, 24, 32, 48, 64. No other values.
- **[rule]** Phone first. Every screen is designed at 375 px wide before anything larger. The owner's review queue also gets a desktop layout.
- **[rule]** Primary action sits at the bottom, in thumb reach, full width. One primary action per screen.
- **[rule]** Left-aligned content on a single column grid. Center only short empty states.

### Touch
- **[rule]** Tap targets at least 48 × 48 px, with at least 8 px between them (gloves).
- **[rule]** Nothing depends on hover. It's a touch app.
- **[rule]** Owner's choice (Dec 2026): tap first, talk second, type last. Area, symptoms, when and where are one-tap tiles and chips; the customer's words go in by voice (Talk button, or the keyboard mic where the browser has no speech recognition, such as iPhone home-screen apps). Anything optional (VIN, engine, shop rates once saved) is folded away.
- **[rule]** Swipes are only shortcuts. Anything done by swiping (e.g. ticking off a check) also has a visible button.

### Typography
- **[rule]** One type family plus one monospace, a fixed type ramp, and no improvised sizes.
- **[rule]** Owner's choice (Dec 2026): black, bold, small text. Body 15 px at weight 500–700, labels 13 px bold, form fields 16 px (so iPhones don't zoom). Line height 1.4–1.5 for body.
- **[rule]** Prices, hours and totals use tabular (fixed-width) numbers so columns line up.
- **[rule]** VINs and scanner codes are set in monospace, so 0/O and 1/I can't be confused.
- **[rule]** IBM Plex Sans + IBM Plex Mono. Industrial and engineered, with strong numerals and tabular figures. Alternatives to look at: `ubuwaits/beautiful-web-type`.

### Color
- **[rule]** No purple, no gradients, no glows, no neon.
- **[rule]** Small palette: ink, paper, one accent, and three status colors (good / caution / problem).
- **[rule]** Body text contrast at least 7:1 (WCAG AAA) because of glare. Generate the palette by target contrast with `adobe/leonardo`.
- **[rule]** Color never carries meaning alone. Confidence always shows the word ("High", "Medium", "Low") next to its color.
- **[rule]** Owner's choice (Dec 2026): shop yellow `#FFD400` ground, black `#0b0b0b` ink and bars, white fields and cards. Always light: the phone's dark mode doesn't change it.
- **[rule]** The photo mark is a thick, see-through red highlighter (`rgba(255,0,0,.45)`), never a thin line.
- **[rule]** Owner's choice (Dec 2026), logo: the wordmark is MECHANIQ in IBM Plex Sans Bold capitals, "MECHAN" in shop yellow and "IQ" in white, on the black bar. The app icon stacks the same two parts: small yellow "MECHAN" over a large white "IQ" on black.

### Detail stays optional
- **[rule]** Owner's direction (Dec 2026): the fewest buttons with the most accuracy. The default view is the answer (most likely cause, the check, the cost, confidence). Everything else (other causes, "How we got this", sources, editing the estimate, the math behind the total, optional inputs) sits in a closed dropdown that anyone can open to learn more.

### Components
- **[rule]** One corner radius for all controls, cards, inputs, sheets and photos: **8 px**. Pills and circles are not used.
- **[rule]** One elevation style: a 2 px black border. A single soft shadow only on sheets that float over content.
- **[rule]** Icons come only from **Lucide** (`lucide-icons/lucide`): 24 px, same stroke weight everywhere. Icons sit next to text, never bigger than the text they label. **No emoji anywhere in the UI.**
- **[rule]** Every component has a defined state for each case that applies: default, pressed, disabled, loading, error, empty.

### Motion
- **[rule]** Motion only to show a change of state: a sheet opening, an item being checked, a result arriving. 150–200 ms, ease-out, no bounce or overshoot.
- **[rule]** No decorative animation, no Lottie, no scroll effects.
- **[rule]** Respect the phone's "reduce motion" setting.

### Loading and waiting
- **[rule]** Every button that starts something switches to a loading state at once, and can't be tapped twice.
- **[rule]** The diagnosis takes 10–30 seconds, so it shows real steps as they happen ("Reading photos", "Checking recalls", "Ranking likely causes"). A bare spinner isn't enough.
- **[rule]** Lists that load show skeletons with the real layout's shape.
- **[rule]** Offline: say so plainly, keep the mechanic's work, and send it when the connection is back.

### Copy
- **[rule]** Short, specific and plain, like a good shop foreman talks: "Front brake pads worn. Check: pad thickness under 3 mm." No taglines, no hype, no exclamation marks.
- **[rule]** Errors say what happened and what to do next: "Photo is too dark. Turn on the flashlight and retake."
- **[rule]** Estimates label where each number came from ("supplier price", "estimate").

### Technical basics
- **[rule]** Real page titles, favicon, and home-screen icons and name (it's installed from the browser).
- **[rule]** No placeholder text, dead links or buttons that do nothing.
- **[rule]** Before a screen is called done: screenshot it at 375 px and 430 px wide (and desktop for the owner queue), run the checklist in `anti-vibe-coded-reference.md`, and fix any hits. Zero hits is the target.

## Process for UI work
1. A **design pass** comes before any screen: settle the [proposed] items with mockups the owner reacts to.
2. Write the tokens (spacing, type ramp, colors, radius, elevation) as one file the whole app uses. No raw values in components.
3. Build screens only from those tokens and shared components.
4. Review each screen against this document and the checklist before it ships.

## Shortlist from the owner's Codex archive (joudrie.github.io/Codex)

Useful here:
- `Leonxlnx/taste-skill`: design-taste rules for coding agents.
- `vercel-labs/agent-skills`: ready-made UI review checklist for coding agents.
- `VoltAgent/awesome-design-md`: concrete design-system documents for agents to follow.
- `lucide-icons/lucide`: the icon set (above).
- `adobe/leonardo`: palettes generated by target contrast (above).
- `carpdiem/ember`: palettes built to stay legible on dim night-shift screens; reference for a dark mode.
- `ubuwaits/beautiful-web-type`: guide to open-source typefaces.
- `pmndrs/use-gesture`: swipe handling for the diagnosis checklist.
- `microsoft/playwright-cli`: visual checks of our own screens.
- `vorpus/performativeUI`: satirical kit of every startup design trope, as a list of what *not* to do.

Not a fit for a work tool (they're for showpiece websites): `react-bits`, liquid-glass libraries, GSAP and scroll-driven kits.
