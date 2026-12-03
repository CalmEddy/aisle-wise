# First-run and map-setup implementation plan

Goal: a new user gets a **working, honest map** in about two minutes, with almost no
typing about geometry, and the app keeps *reported* locations apart from
*assumed* ones.

## What already exists (build on it, don't rebuild)

| Need | Already in the code |
|---|---|
| Assumed vs. reported places | `Place.guess` (drawn dashed), `Location.exact` (`core/locate.ts`), `Location.kind` = spot / clue / guess / unknown / not-sold |
| Template starting map | `core/templates.ts` + `data/storeTemplates.ts`: **seeds** (weak answers) are replaced by the first real answer for a kind. Only seeds with confidence ≥ `PIN_CONFIDENCE` (0.7) reach the map. This is why Cereal has no shelf in the typical store. |
| Door step | `layout.gen.setup === 'entrance'` and the setup card in `ShoppingView.tsx` (~1867) |
| Visual question pattern | `PlacementCard.tsx` (numbered ghost spots on a mini map) |
| Text questions to replace | `LayoutQuestionCard.tsx` and `learn.ts: questionFor` |
| First-run flag | `aw.welcomed`; `IntroSheet.tsx`; e2e in `e2e/intro.e2e.ts` |

## Principles

1. Nothing the user didn't say is shown as if they said it.
2. One question at a time, always answerable by tapping a picture.
3. Every step skippable. "Not sure" is a valid answer.
4. Build mode is for repair, never for onboarding.
5. Existing users and existing stores see no change in saved data.

## Phase 0 — Quick wins (S, 1–2 days, ship alone)

- Fix the add box being clipped under the tab bar at 390×780 (check `.shop-compose` bottom offset vs. tab bar).
- `StoreSheet.tsx`: rename **+ Here** to **Next**. Label Demo Market **Sample store**; on first run the active store is none until the user picks one or taps "Try the sample".
- Empty state: one primary action ("Add an item"); remove "Set up your store map" link when a map exists.
- Label the five icon-only map tools (`MapTools.tsx`) and fit the map to the screen in Edit map.
- Add an e2e for the whole first-run path (see Phase 6) so later phases don't regress it.

## Phase 1 — Trust model: reported vs. assumed (M, 3–4 days)

Derive a status from existing data first; no schema change.

- New `core/trust.ts`: `locationStatus(location, layout) → 'told' | 'inferred' | 'assumed' | 'unknown' | 'not-sold'`.
  - told: saved spot, or a clue the user gave (`exact: true`).
  - inferred: `exact: false` (inherited from a same-kind neighbour or category).
  - assumed: the place is `guess`, or it exists only because of a template seed.
- Display: list row shows a small "≈" chip for inferred/assumed; the map dot is dashed. Row action **Confirm** (one tap) saves the location and turns it "told".
- Rule in `core/clues.ts` / `generate.ts`: an answer places only the item it was about. Generated neighbours (e.g. all of "Aisle 7"'s parallel aisles) are created with `guess: true` and listed as such. Add a unit test for each of: Produce answer, Aisle-7 answer.
- Decision needed: if we later want provenance on **saved** locations (checked-off vs. typed), that adds a `Product` field that syncs to households. It needs an `APP_PROTOCOL` bump and a migration note (`src/sync/version.ts`). Defer unless Phase 1 shows the derived version is not enough.

Tests: `trust.test.ts`, extend `locate`/`generate` tests. Acceptance: no assumed place is ever drawn solid; Confirm flips status.

## Phase 2 — Visual store setup (L, 1–1.5 weeks)

Replace StoreSheet → TemplatePicker → setup card with one `SetupWizard` (full-height sheet; steps keep the map large).

1. **Store + shape** (merge naming and template): name field (prefilled if location is granted and a nearby store is known), four existing template thumbnails, plus **Not sure** (= typical supermarket). Aisle count and "More layouts or blank" move under **Adjust**. One **Next** button.
2. **Door**: full-width map, tap the door. Larger hit target and a visible door marker that stays on the map afterwards.
3. **Which way?** (replaces the Mirror checkbox and the `aisleOne`/`produce` text questions): two small pictures of the map as seen from the door, one the mirror of the other. Tap the one where Aisle 1 / Produce matches. Maps to `gen.aisleOne`/`gen.produce`.
4. **Landmarks** (optional): chips Produce, Bakery, Deli, Meat, Dairy, Frozen, Checkout. Drag/tap onto the map. Reuse `placementOptions` ghost spots; chips are the front end of `PlacementCard`, not a new system.
5. **Start shopping**: map shown with dashed "approximate" parts.

Note: a store created with **Empty shelves** (`gen.blank`, the default when there is a list) skips every seed, so the pre-fill below applies only to the **Typical aisles** start.

Pre-fill aisles (makes the map useful on day one): add or raise seeds for the common aisle categories (cereal, canned, pasta, snacks, baking, drinks, household) in `storeTemplates.ts`. Render low-confidence seeds as **assumed** (dashed, via Phase 1) instead of dropping them below `PIN_CONFIDENCE`. Keep the confidence value for sorting, and show assumed aisle labels as "Aisle 4 · Cereal?".

Also: location permission is requested only from **Remember this location**, with a one-line reason.

Files: `StoreSheet.tsx`, `TemplatePicker.tsx`, new `SetupWizard.tsx`, `ShoppingView.tsx` (remove the setup card branches), `templates.ts`, `storeTemplates.ts`, `LayoutQuestionCard.tsx` → `VisualQuestionCard.tsx`, `PlacementCard.tsx` (direction thumbnails instead of the Up & down toggle).

Out of scope this round: new abstract shapes (cross-passage, open area). Revisit after seeing which template people pick, and only with route-planner support.

Acceptance: from a fresh profile, a user reaches a list sorted by an approximate map in ≤ 5 taps and no typing beyond the store name; every step has Skip.

## Phase 3 — One shopping screen (M–L, ~1 week)

- **List / Map segmented switch** at the top, replacing the strip / full / hidden map states (`display.mapView`). Selected list and store stay visible; add field always visible.
- **One item-details sheet** (`ItemDetailsSheet`): replaces the ⋯ menu content and the separate inline/qty/note paths; opened the same way from list rows, search results and map taps. Inline qty stepper stays as a shortcut. Large checkbox stays; swipes remain optional.
- **Duplicates** in `AddItemsSheet.tsx`: already-listed items show **Add one more** / **Edit**.
- **One question at a time**: a single question queue in `App.tsx` that merges layout questions, placement cards and "Where was it?"; at most one is visible, the rest wait.
- "Tap where it is" button on items with no shelf (replaces "No Breakfast & Cereal shelf on the map").

Acceptance: edit amount/note identical from all three surfaces (e2e).

## Phase 4 — Fixing the map and finishing a trip (M, ~1 week)

- **Fix this part**: tapping a shelf/area on the map offers illustrated actions: Move, Rotate, Split with a passage (`core/cut.ts`), What's here? (category chips), Delete. Implemented on top of existing `build.ts`, `cut.ts`, `brush.ts`; Build mode stays reachable under Stores → Edit map for power users.
- **Finish trip first**: `TripDoneCard.tsx` shows bought and remaining items with **Keep for next time**, then offers an optional "Review the map" (the deferred questions). Check against existing Clear cart behavior first.

## Phase 5 — Guided tour and checklist (M, 3–4 days; needs Phases 2–3)

- New `useTour` hook with `data-tour` anchors and a spotlight overlay; progress saved under `aw.tour`.
- Replace `IntroSheet` with one welcome screen: **Make a shopping list** / **I'm shopping now**, with a separate **Practice with the sample store** link.
- Steps: pick map → tap door → add 3 items (suggestion chips) → watch it sort → tap **Got it** and read the "saved at … Change" toast → answer first visual question.
- Checklist card on the empty state and under ⓘ: confirm aisles after the first trip, invite household, try voice. Share/household/category tools are revealed after the first trip; sheet wording separates **Send a copy** from **Share a live list**.
- Existing users (any saved items/products/layouts) never see the tour; ⓘ can open it.

## Phase 6 — Verification and rollout

- Update `e2e/intro.e2e.ts` and add `e2e/first-run.e2e.ts` (fresh profile → list sorted → check-off → toast → Confirm).
- Unit tests per phase (trust, seeds, wizard state machine). `npm test`, `npm run typecheck`, `npm run e2e` must pass; CI already runs them before deploy.
- Phone-width visual checks at 360, 390 and 430 px; a11y labels on every new control.
- Update README (How it works, Wording guide: add **Assumed**, **Confirm**).
- Ship behind a `aw.flags.newSetup` localStorage flag for one release; remove after it's verified.

## Order and effort

| Phase | Effort | Depends on |
|---|---|---|
| 0 Quick wins | S | none |
| 1 Trust model | M | none |
| 2 Visual setup | L | 1 |
| 3 One shopping screen | M–L | 1 (2 helpful) |
| 4 Fix & finish | M | 3 |
| 5 Tour and checklist | M | 2, 3 |
| 6 Hardening | ongoing | all |

Phases 0 and 1 can ship as separate small PRs. 2 and 3 can run in parallel after 1.

## Risks

- `generate.ts` (851 lines) and `clues.ts` encode the arrangement logic; changes to "an answer only places itself" can shift existing stores. Mitigate with snapshot tests over existing sample stores (`samples.test.ts`) before and after.
- Showing more seeds as assumed could mislead if the seed data is weak. Keep confidence-based wording ("Cereal?") and make Confirm obvious.
- Household sync: any new saved field needs a protocol bump; derived statuses avoid that.
- Small-screen map taps: test the door and chip placement at 360 px.

## Decisions for you

1. Keep status derived (no schema change) for now? (Recommended.)
2. Ship each phase to the live link as it lands, or hold 2–5 behind the flag until all are done?
3. Should the sample store stay installed for everyone, or only appear when "Practice" is chosen?
