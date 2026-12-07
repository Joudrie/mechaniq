# Mechaniq

Phone tool for a family-run auto repair business: photo + car + symptom → diagnosis → cost estimate the owner reviews. Customers never see it.

- Design: `docs/superpowers/specs/2026-12-07-mechaniq-photo-to-estimate-design.md`
- Current plan: `docs/superpowers/plans/2026-12-07-phase0-accuracy-test.md`

## Delivering work: read first

- Never deliver anything as a claude.ai artifact. The owner wants everything on GitHub.
- Ship by committing, pushing, merging to `main`, and publishing the site, then give the user the live link.
- The phone app is `site/` (static HTML, no build step). It is served by GitHub Pages from the `gh-pages` branch at https://joudrie.github.io/mechaniq/. Publish with `git subtree push --prefix site origin gh-pages` from `main`.
- Shop rates per location live in `site/rates.json` (`{"locations":[{"location","laborRate","markupPct","suppliesPct","partsTaxPct","laborTaxPct"}]}`).
- The app calls the Claude API from the phone with a shop API key each user enters in Settings (stored only on that phone). Never commit a key.

## UI work: read first

Before designing or building any screen, read `docs/design/ui-principles.md` and follow it. It's the owner's standing instruction: nothing that looks "vibe coded" (no purple gradients, no emoji as UI, no sparkle icons, no random spacing or radiuses, no missing loading states). Run the checklist in `docs/design/anti-vibe-coded-reference.md` on every screen before calling it done.
