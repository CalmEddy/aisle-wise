# Category chips everywhere, and graphical placement cues

Two goals:

1. **Chips.** The "tap a department chip, put it on the map" pattern from new-store setup
   becomes the way to add and label areas everywhere (map editor, Fix this part, the brush,
   blank-store setup), not just in setup.
2. **Placement cues.** When an item is placed for the first time, show it **on the map**
   (highlighted spot, tap to keep, tap elsewhere to move) instead of a text box with
   "Change" and "Undo".

## What exists today

### Chips
| Where | What it does now |
|---|---|
| `DeptWallsSheet` (setup step, trip-end offer) | Department **chips** on a little store box: drag or tap onto a wall. Chips: Produce, Bakery, Deli, Meat, Dairy, Frozen, Floral, Pharmacy (`DEPTS` in `core/clues.ts`). |
| `WherePanel` ("Describe where it is") | Department chips (`DEPTS`) as one way to say where an item is. |
| Map editor, **Area** tool (`AreaPanel`, `addArea` in `App.tsx`) | Draw a rectangle, **type a label**. The area is created with `categories: []`, so it has a name but stocks nothing: items of that kind don't route there until someone opens the shelf editor. |
| Map editor, select a part (`PlacePanel`) | "What's here?" is an ordered list plus a `CategoryPicker` **dropdown/search**. |
| Aisle brush (`BuildTools.tsx`) | Left and right side categories chosen with `CategoryPicker`. |
| `Fix this part` (Stores tab) | "What's here?" opens that same `PlacePanel`. |
| Blank-store guide (`setup: 'blank'`) | Text: "Tap to place an open area (produce, endcap…)". |

The gap: **naming an area and saying what it stocks are two separate, text-driven steps** in
the editor, and the chip pattern users liked only exists in setup.

### The placement box
Three text boxes appear after an item gets a place:

1. `quietSavePlace` (`ShoppingView.tsx`): "Bananas: saved at Produce · **Change** · **Undo**" after a
   check-off the app could place by itself.
2. `ToastBar`: "Milk added · Dairy · **Change place** · **Undo**" after an add, plus a "Move here /
   Keep …" question when a cart item is saved somewhere else.
3. `saveWhere` and friends: "Chicken: Meat · **Undo**" after the user answers a "Where was it?".

The map already has pieces to build on: `pins` (pulsing red ring), `changedIds` (outlined parts,
used for map edits), `highlightId`, numbered `ghosts` (tap targets), `pendingId`/`pendingAt` (a
tap-to-place preview) and `changeFocus` (the small map re-centres on a changed part for 4 s).

## Part 1: one chip system

### The component
`CategoryChips` (new, `src/components/CategoryChips.tsx`):
- Chips are the 8 departments plus the 22 top-level categories (the same list as the Items tab),
  each with its icon and colour from `looks`. **More…** opens the existing `CategoryPicker` for
  subcategories.
- Modes: **choose one** (naming an area), **toggle many** (what's here), **tray** (chips that are
  not on the map yet, tapped to place).
- One place for the rules: picking **Frozen** sets `temp: 'frozen'`, **Dairy** sets
  `temp: 'chilled'`, a department chip sets the label and `categories`, so colour, icon and routing
  all follow from one tap.

It replaces the three ad-hoc chip lists (`DeptWallsSheet`, `WherePanel`, setup) so they look and
behave the same.

### Where it goes
1. **Map editor, Area tool.** After you drag the rectangle, `AreaPanel` shows the chips under
   "What is it?". One tap sets the label **and** what it stocks. A text field stays under
   **Other…** for a custom name.
2. **Add a department tray** in the Edit map sheet: chips for departments not on the map. Tap one,
   numbered ghost spots appear on the map (the `PlacementCard` pattern), tap a spot to place it.
   This is the setup step, available any time.
3. **Select a shelf or area:** the floating `MapTools` bar (today only Delete) gets a
   **What's here?** action that opens the chips in place.
4. **Fix this part:** "What's here?" shows chips (selected ones filled, tap to toggle). The ordered
   list moves under **Order** for people who care about the order along a shelf.
5. **Aisle brush:** left and right side categories as chips instead of the dropdown.
6. **Blank-store setup:** "Tap to place an open area" becomes the chip tray plus ghosts.
7. **Items tab → "Needs a place":** the same chips to say where a kind of thing lives.

### Model and routing
- `addArea(rect, label)` gains `categories` and `temp` (so `locateProduct` routes items to it at
  once). A shared helper in `core/build.ts` does it for shelves too.
- Chips that change a generated part lock it the way edits do now (`gen.locked`), and clear its
  `guess` flag: choosing is an answer.
- No new saved fields.

## Part 2: placement cues on the map

### The cue
After an item gets a place, instead of a text box:

- A **marker** appears at the spot's `mark`: a pulsing accent ring with the item's icon, and its
  shelf or area gets an outline (the `changedIds` style). One small label: "Bananas".
- **Tap the marker to keep it.** The ring stops pulsing and settles to a solid dot. Nothing is
  saved by the tap: the place was already saved when the marker appeared.
- **Tap another shelf or area to move it.** The marker slides there (the existing placing-map
  `tapPlace` does the saving).
- A small **↶** on the marker undoes it. There is no text box, and no long-press or shake: long-press
  is reserved for the editing options on list items.
- **The marker fades away after a few seconds** whether or not it was tapped (about 5 s; a tap makes
  it settle first, then fade). On a phone the small map re-centres on it (`changeFocus`); if the map
  is hidden, it opens just for the cue.
- After it fades, an unconfirmed guess shows as the normal dashed ≈ dot, and the ≈ pill on the row
  (**Confirm**) still works, so ignoring the cue costs nothing.

### Which flows use it
| Today | New |
|---|---|
| `quietSavePlace` toast | Marker on the guessed spot. |
| "Where was it?" answers (`saveWhere`) | Marker on the answer's spot. |
| `ToastBar` add summary | Keep as a one-line confirmation, but drop **Change place** and **Undo**: the row's ⋯ and the standard Undo cover them. |
| Cart conflict ("It's saved at X, is it here at Y?") | Two markers on the map (old: grey, here: accent). Tap the one that's right. |
| Build-mode banners (`BuildNote`) | Same marker and ↶ on the shelf that was created or extended. |

### Pieces to build
- `PlacementCue` (new): the SVG marker, outline and ↶, drawn through `StoreMap` children.
- A `cue` state in `ShoppingView` (item, spot key, snapshot, timer) replacing the `setToast` calls
  listed above.
- Accessibility: the marker is a button with a label ("Bananas is at Produce. Keep it"); the toast's
  text becomes the live-region message.

## Phases

| # | Work | Effort | Depends on |
|---|---|---|---|
| A | `CategoryChips` + Area tool chips (label, categories, temp in one tap); `addArea` change | M | none |
| B | Chips in Fix this part, MapTools "What's here?", the brush | M | A |
| C | "Add a department" tray with ghost spots; blank-store setup uses it | M | A |
| D | `PlacementCue`; replace the `quietSavePlace` and `saveWhere` toasts | M–L | none |
| E | Cue for the cart conflict and build-mode banners; trim `ToastBar` | M | D |
| F | Items tab "Needs a place" chips; unify `DeptWallsSheet` / `WherePanel` onto `CategoryChips` | S–M | A |

A and D are independent and can ship separately. Each phase gets unit tests for the rules
(chip → label, categories, temp) and e2e tests for the taps.

## Risks
- **Chips can't cover everything.** About 100 subcategories exist. **More…** keeps the long tail
  reachable, at the cost of a text step for rare cases.
- **A tap-to-keep cue can get ignored.** The dashed ≈ fallback means ignoring it costs nothing.
- **Small map on a phone.** The marker has to be visible at the strip's size; test at 360 px.
- **Cue on a hidden map.** Opening the map for a cue shouldn't shove the list around; use an overlay
  rather than changing `mapView`.
- **Learning from guesses.** `learn.ts` counts saved spots as evidence. An auto-placed guess that the
  user never confirmed currently counts like an answer (accepted: see Decision 1).

## Decisions (settled)
1. **"Keep it" saves nothing.** The marker only stops pulsing. Known limitation: an auto-placed guess
   that nobody tapped still counts as "told" in the trust model and in map learning (`learn.ts`).
   A saved "confirmed" flag would fix that later, but needs a sync protocol bump, so it is out of
   scope here.
2. **Undo is a small ↶ icon on the marker.** Long-press stays free for editing options on list items.
3. **The marker fades away after a few seconds.**
4. **Chips = departments plus top-level categories, with More… for subcategories.**

## Related, not in this plan
- **Long-press on a list item for its editing options.** Requested separately. It would be a shortcut
  to the ⋯ details sheet that rows and search results already open. Nothing in this plan uses
  long-press, so the two don't collide. Rows already handle swipes (right: got it, left: remove /
  not sold here), so the long-press needs a movement threshold that cancels it when a swipe starts.
