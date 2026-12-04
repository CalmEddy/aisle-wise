# Aisle Wise

A grocery list for your phone that knows where everything is in the store.
It puts your list in the order of the shortest walk through the store, and
re-orders it as you move.

## How it works

1. **Add items** – start typing; every suggestion shows where it is in the
   current store and has two buttons:
   - **+ List** adds it to your list.
   - **🛒 Cart** means you're holding it: it's checked off (or added as
     already in the cart). If it has no saved location in this store, where
     you're standing is saved. If it's saved somewhere else, the app asks
     whether to move it here or keep the saved place.
   Anything new you type joins the master list at your current spot. A
   banner confirms each add, with **Change place** and **Undo**.
2. **Plan the route** – items picked up at the same spot are grouped into one
   stop, and stops are ordered for the shortest walk from where you are to
   the checkout. Each shelf or area is picked up in one pass (walked end to
   end, in whichever direction is shorter), so a place is never split; only
   the order of places is optimised. The store floor is a grid; shelves
   block walking, so distances are real paths around them
   (`src/core/floor.ts`, `src/core/route.ts`).
3. **Follow along** – checking off an item moves you to that spot, and you
   can tap anywhere on the map, or a place or section name in the list
   (e.g. "Pasta & Rice"), to say where you are. Each move re-plans
   the rest of the list.
4. **Move items** – drag an item's ⠿ handle onto the exact spot on the map,
   or onto another item. The location is saved on that grocery item for this
   store only. **Change place** (in the ⋯ menu) opens the map: tap a shelf or
   area to zoom in, then tap the exact spot. Spots are saved relative to the
   shelf or area, so they stay right if you move or resize it. A shelf can be
   reached from either side; the route uses whichever is closer.
5. **Stops** – items on the same shelf or in the same area share one card,
   listed in walking order with where each one is ("near the top"). Items on
   the same square count as one spot (tomato soup and vegetable soup side by
   side are picked up together).    Tap the **sort** control on the list strip to
   cycle **nearest → category → A–Z**. The map shows a dot for each
   item; tap 📍 on an item to pinpoint it with a red pulsing circle.
   On each row you can change **qty** and **rename** inline; tap **⋯** for
   **unit** (each, box, bag, pack…), **price**, note, category, place, or
   **not available at this store**. Each item shows its category icon
   (switch off with **Icons in list**). Items not available here, and items with no location yet,
   are listed at the bottom under "Not on the route". The add panel docks at
   the bottom so the list stays visible as you add.    On the **Items** tab, an
   item can have **several categories**; sibling subcategory chips switch
   quickly, and **Clear** on the location row marks the place **unknown**
   (instead of falling back to Automatic). Tap a grey **subcategory heading**
   (or **Move** on the Categories tab) to rename it or put it under a
   different section — e.g. move Nut Butters out of Breakfast & Cereal.

## Mapping as you shop (and Edit map)

Most of the time you **don’t** draw the store by hand. Add your store from a
typical layout, then tick items off: when the app has a clear guess it saves
it (with **Undo** / **Change**); when it isn’t sure it asks “Where was it?”.
Answers redraw the map (`src/core/generate.ts`). Door and shelf-length
guesses apply quietly at the end of a trip.

### Starting with empty shelves

When you add a store you choose how its shelves start. **Empty shelves** (the default once you
have anything on a list) draws the aisles and an empty run of shelving on each outer wall, with
none of the layout's guessed categories. Once you've set the door, **Stock shelves** opens by
itself with chips for the kinds of things on *all* your lists, most first, each with its item
count (**More…** finds any other). With no list yet it offers the six most common kinds.
**Typical aisles** is the older start, with the layout's guesses drawn dashed.

That first time, Stock shelves comes with a short **Stocking tour** (skippable, and always back under
**Tour** in its header): drag a kind onto a shelf; drop more than one on the same shelf (in this
setup a drop goes *beside* what is there, so nothing is replaced by accident); **Take off** (or drag a
section off the shelf, or press its × when the shelf is tapped) if one is put on by mistake, with **Undo**; switch the chips to **Your
list** and drop an item on the exact spot where it is (its place is saved, and the shelf takes its
kind if nothing there stocks it; one Undo takes back both); and **Edit map** with the Section editor
to draw, move or split shelves.

### Stocking the shelves on the map

**Stores → Stock shelves** is for correcting the guess without opening any editor.
The map shows each shelf in coloured sections with icons, and the categories wait
in a tray under it (departments, then aisle goods, **More…** for any other).

- **Drag a category onto a shelf.** Over the middle of a section it **replaces**
  that section (drop Cereal on Soup & Broth and that part becomes Cereal); near
  where two sections meet, or at an end, it is **added** there. While you hold it,
  the map outlines the section it would take (or draws a bar between sections) and
  a line says exactly what will happen. A category already on the shelf moves
  rather than appearing twice; a cold one (Dairy, Frozen) also marks the shelf as
  a fridge or freezer.
- **Or tap, then tap.** Tap a category, then tap shelves one after another to
  paint it on; tap the chip again to stop. Picking one up outlines where it
  already lives, and dashed chips are not on the map yet.
- **Move what is there.** Drag a section onto another section to swap them (on the
  same shelf, to reorder; on another shelf, to trade places), or between sections
  to move it. Tap a section for its card: ◀ ▶ reorder, **Move…**, **Take off**; drop a
  section on the tray to take it off.
- **Zoom** with pinch, the + / − buttons, or the wheel; one finger pans when it
  starts on bare floor.

What it does for the rest of the app (`src/core/stock.ts`): the sections you see
are written back as set by hand, what you took out stays out even if items of it
were put there, and a part the map only guessed stops being dashed. Items saved
on that shelf for a kind that is no longer there lose that saved spot and go by
their kind again (you are told how many). Every change has **Undo**. And the other
way round: putting an item on a section of another kind (Change place on Shop or on the
Items tab, or dragging it in Edit map) offers **Make it Cereal**, with Undo. Edits to a generated map are
kept when it is rebuilt from answers.

**Edit map** (the “Edit store map” row in Shop’s **List options** menu) is for drawing shelves by
hand while you walk. Check items off or tap 🛒 Cart where you stand; the map
grows around you (`src/core/build.ts`). Nearby shelves extend automatically;
only a **Keep / Move here** conflict still asks. Tap a shelf or area to edit
it. Also: **+ Area here**, **Turn shelf**, entrance / checkout markers, and
stepping past the edge grows the store.

## Grocery items and categories

The **Items** tab holds the master list of grocery items (about 290 to start).

- Search, add, rename and delete items, and set each item's category.
- For each store, choose whether it's **available there** and **where it is**:
  "Automatic" uses wherever that store stocks the item's category, or pick
  a specific shelf or area.
- Under **Categories**, add, rename, reorder and delete categories (Dairy,
  Snacks, Pharmacy, …), and tap a category's colour or icon to change it.
  Every starter category has its own colour and icon (🥛 Dairy, 🍝 Pasta…).

Switches under the map turn **colours on the map**, **icons on the map** and
**colours in the list** on or off (remembered per phone).

## Getting started (first visit)

A first-time user sees a short welcome with two ways in, plus **Practice with the
sample store**:

- **Make a shopping list** opens the **Lists** tab and teaches the list tools:
  add three things (tap a starter chip, or **Type my own**), say how many
  (`2 milk`, `flour (big bag)`, several at once with commas, with a **Try it**
  button), and the handy tools (− / +, remove, voice, Buy again, more lists).
  **Start shopping** then goes to Shop: see the list in walking order (and what
  **≈** means) and how to tick things off.
- **I'm shopping now** picks a store and does the Shop steps.

Every card has a **Next**; the "add three things" and "tick one off" cards also
move on by themselves when you do them. **Skip the tour** ends it.

A **Getting started** checklist stays on Shop and Lists until it's done: add your
own store, add three things, finish a trip, and, after a first trip, confirm a
few places and share with your household. **Hide** folds it into one line
("Getting started · 3 to go") that opens it again.

**Help (?)** is at the top of every tab. It replays either tour, brings the
checklist back, and has short tips for making a list, shopping and the map.

- **Share this list** and **Household** stay out of List options for a new user
  until the first trip is done (or the checklist is folded away).
- People who already had data never see the tour or the checklist unless they ask
  for them from Help, and keep their sharing tools.
- While you type in the add box, matching things come first and "Add “…” as a new
  item" is last; the sort control and hints step aside. On Shop the suggestions pop
  up **above** the box (best match nearest it), so the keyboard can't cover them;
  on the Lists tab, where the box is near the top, they stay below it.
- Progress is kept on the phone under `aw.tour`; the steps are in
  `src/core/tour.ts`.

## Setting up a new store

Tap **Add a store** (Stores tab → Change store). One screen asks for the name
and which map looks most like the store (**Not sure?** the typical supermarket
is a fine start; the number of aisles is under **Adjust**). Then:

1. **Tap the door** on the map.
2. **Pick the picture**: two views of the map from the door, with Aisle 1 and
   Produce on the right or on the left. (**Not sure** skips it.)
3. **Place the departments.** A little store box with chips for Produce,
   Bakery, Deli, Meat, Dairy and so on along its walls. Tap **Done** if it looks
   right, or drag a chip to where it is (or **Skip**). What you confirm stops
   being drawn as a guess.
4. **Start shopping.** Everyday aisle goods (cereal, pasta, snacks, paper
   goods…) already sit on aisles, and everything the app only assumed is shown
   as a guess: dashed on the map, and a **≈** on the item. Tap **≈** to confirm
   an item is where the list says; checking an item off saves its place too.
   Parts of the map that came from the usual order (not from anything you said)
   are drawn dashed until you answer.

## The Shop screen on a phone

- **List / Map** at the top switches between the list with a small map near you
  and the whole store map.
- The add box sits under the list. On a long list, a slim **Add an item** bar
  above the tab bar takes you back to it.
- Searching for something already on the list offers **+1** (one more) and
  **Edit** (the same ⋯ details as on the list row).
- An item the map has no shelf for yet shows **Tap where it is**, which opens
  the map to place it.
- **Where it went, on the map.** When an item gets a place (a check-off the app
  could place by itself, a "Where was it?" answer, or a place you tapped), the map
  shows a pulsing marker with the item's icon, outlines the shelf, and a small
  message says what happened. **Tap the marker** to keep it (it stops pulsing and
  fades; nothing more is saved, the place was already saved), or **tap another
  shelf** to move the item there. The marker stays until you pick up the next item, so there is time to see it.
  The message has three icon buttons: ✓ keep, ✎ say where it is another way (a
  stand, a wall, where you're standing), ↶ undo. With the map hidden, the old
  one-line message is used instead.
- **Put in the cart where you're standing** (**Got it** in the Add box while you're in
  an open area) uses the same marker for where it was saved. If the item is already
  saved somewhere else, the map shows **both** places, the saved one in grey and where
  you are in the accent colour, with a small question: **Keep** the saved place, or
  **It's here**. Tapping a marker (or its area) answers it too. If you don't answer,
  it fades after about 10 seconds and the saved place stays. Adding to a list just
  confirms in one line, since the Add box has its own Undo.

## Fixing the map without the editor

On the **Stores** tab, tap any shelf or area on the map to open **Fix this
part**: **Turn it**, move it one square at a time with the arrows, say
**What's here?** (what's stocked, which side, fridge or freezer), or
**Delete** it. Delete can be undone from the toast. Anything you change counts
as your answer, so the part stops being drawn as a guess. **Edit map** is still
there for drawing a whole map by hand.

## Finishing a trip

When everything is in the cart, **Finish trip · clear cart** comes first. Below
it, an optional group (**help the map for next time**) holds the questions the
trip raised: where things were, which side Aisle 1 is, the departments. You can
ignore it. To finish early, open **In the cart** and tap **Finish trip now**:
anything not bought stays on your list for next time.

## Saying where something is, on the map

The place picker (the **Map** button on an item on the **Items** tab, and **Change
place on the map** on Shop) now starts from the item's kind:

- The shelves and areas that stock that kind are marked with **numbered badges**
  (up to six, in reading order). Tap a number to choose it, or tap the map for an
  exact spot. If the kind lives in more than one place, the picker opens on the
  whole store so every number is visible.
- If no shelf stocks the kind yet, it says so. **Another kind…** shows chips for
  any other kind (its shelves get numbered), for when the item belongs with
  something else.
- On the Items tab, **Needs a place** rows have a **Where?** button that opens
  the picker for the current store without opening the item. Saving takes the
  item off the list, with Undo.

## Store layout editor

Open the **Store layout** tab to build your own stores:

- **Shelves** are single sticks, one square thick, running up-and-down or
  side-to-side, any length. Give each a **label** – it's written on the
  shelf itself on the map. Walkways are simply the floor between shelves,
  so two shelves facing each other make an aisle (pasta on one, soup on the
  other).
- **Open areas** are rectangles you can walk through, for departments like
  Produce, Deli or Bakery. After you drag one out, tap a chip under **What is it?**
  (the departments, then aisle goods like Snacks or Pasta, with **More…** for any
  other category): one tap names it, makes it stock that kind of thing, and keeps
  Frozen and Dairy as freezers and fridges. You can still type a different name.
- The same chips say **what's on** a shelf or area: select one (in **Fix this part**
  on the Stores tab, or in the editor, where a 🏷 **What's here?** button on the
  map jumps to them) and tap a kind of thing to put it there, tap again to take it
  off. Cold kinds set fridge or freezer. A category added with **More…** shows as
  its own chip so it can come off. The order along the shelf is under **Order
  along the shelf** for people who care. The **aisle brush** picks what each side
  stocks the same way (a **Stocks:** button opens the chips).
- **Add a department without drawing.** In the Area tool, tap a department chip
  *before* drawing and a few numbered spots appear on the free floor (against the
  walls, clear of shelves, the door and the checkout). Tap a spot and the area is
  placed with its label, what it stocks and fridge or freezer; move and resize it
  after. Chips for kinds already on the map show a ✓, so what's missing stands out.
  Dragging your own rectangle still works.
- Tap a shelf or area to choose **what's on it**: an ordered list of
  categories along the shelf (or across the area). Each category's section
  shows on the map in its colour, with its icon.
- Stores made before shelves had "aisles"; each one is turned into two
  shelves (its left and right sides) automatically, keeping saved item
  locations (`src/core/migrate.ts`).
- Drag shapes to move them and drag the round handle to resize, or use the
  arrows and +/− buttons for exact changes.
- Set where the **entrance** and **checkout** are.
- The editor warns you if something can't be reached or a kind of product
  isn't stocked anywhere.
- Keep several stores, and pick the one you're shopping in from the list
  header. Copying a store also copies where its items are.

## Several lists

Tap the list name under the store (📝) to manage lists:

- Keep a main **Shopping list** for today's trip, plus reusable lists
  (weekly staples, a recipe, a party). Creating a list doesn't yank you
  off the trip you're on — choose **Shop this list** or **Add items** when
  you're ready.
- **Add from other lists** copies what's still to buy onto the list you're
  shopping; the sources stay intact for next time.
- **⋯** on a list: rename, duplicate, reorder, clear checked/to-buy, or
  delete (with Undo). On an item: **Move to…** / **Copy to…** another list.
- Which list you're shopping stays per phone. Lists are private unless you
  share them with your household (see **Households** below).

## Sharing

To send a one-time copy, tap **Share** on a list, then **Send a copy
instead…** (or **Share this store** in the Stores tab). Choose what to send:

- **Shopping list** — unchecked items on the list you’re shopping.
- **This store’s map** — the layout, its categories, where items are in
  that store, and which items it doesn’t carry.
- **Both** — one link with the list and the map together.

Send the link any way you like (the phone's share menu, text, email). When
someone opens it, Aisle Wise shows what was shared and lets them add it —
onto their current list, or as a **new named list**. A store they already
have can be updated in place. Shared lists skip items already on the
chosen list, and new grocery names join their master catalog.

The shared data is packed into the link itself, after `#`, so it is never
uploaded anywhere. Links are copies: later changes aren't synced, so share
again to send updates (`src/core/share.ts`). For lists that stay in sync,
share them with a household.

## Households (live sharing)

Sharing is per list. Tap **Share** on a list and switch on **Share with
household**. If you don't have a household yet, the sheet walks you through
creating an account (email + password) or signing in, then creating a
household or joining one with an invite code or link, and the list is shared
when you're done. Lists you don't share never leave your phone, including
their items, and new lists start private. (A list can also be shared as you
create it.)

Everyone in a household shares its grocery items, categories and stores, plus
the lists that have been shared with it, and changes appear on everyone's
phone as you shop. Where you're standing, which store you're in, and which
list you're shopping stay per phone. It keeps working offline and catches up
when the signal returns.

Stopping is gentle: unsharing a list gives everyone their own copy and stops
syncing, and nothing is deleted. Sharing it again later merges the copies.
Leaving a household (or signing out) makes all your lists private again. When
you join or create a household you're asked which of your lists to share, and
none are ticked to start with. The default **Shopping list** joins the
household's one, combining the items. Manage everything else (members, invite
code, which lists are shared, leaving) under **Household** in the list options.

How it works: the shared data is split into small documents stored in
Supabase (`docs` table), one per list item, grocery item, category, named
list and store, so two people editing different things never overwrite each
other (if you both change the very same thing at once, the last change wins). Each phone sends what changed and
receives other phones' changes live; the last change to a document wins
(`src/sync/engine.ts`). Database rules only let members of a household read
or change its data (`supabase/migrations/`). Each household has an **owner**
(the creator; ownership passes to the longest-standing member if they leave).
Only owners rename the household, remove members or change the invite code.
Invite codes are 16 characters, wrong guesses are limited to 5 an hour per
person, and a household holds at most 20 people. Documents are limited in size
and number so one household can't fill the database; the numbers live in
`aw_limit()` in the hardening migration. Deleting an account hands its
households on instead of deleting them. In the household sheet, the owner
sees **Remove** next to each member and **Make a new invite code**; anyone can
**Leave household** or **Delete my account…** (typing DELETE to confirm).

### Live sharing setup (one time)

Production builds read the project URL and anon public key from
`.env.production` (safe to commit: the anon key is meant to be public; the
database rules protect the data). To rotate without editing that file, set
GitHub Actions Variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` instead; the
deploy workflow uses them when both are present.

For a new Supabase project:

1. **Create the tables.** In your Supabase project, open **SQL Editor**,
   paste the contents of each file in `supabase/migrations/`, in order
   (`20261024…households`, then `20261127…purchases`, then
   `20261128…hardening`, then `20261129…category_docs`, then `20261130…min_client_version`), and run them. They're safe to run again, except
   that re-running the first one puts its older, looser rules back; if you
   do, run the later files again. To confirm it worked, run
   `supabase/check.sql`: every row should say OK.

   **Shutting out old app versions.** Every request carries the app's sync
   protocol (`APP_PROTOCOL` in `src/sync/version.ts`). The last migration adds
   a minimum, which starts at 0 (nothing is refused). After deploying a build
   you need everyone on, raise it in the SQL Editor:
   `update public.app_config set value = 1 where key = 'min_client_protocol';`
   Older builds (including ones from before this check, which send no version)
   are then refused when they try to save; they show "Update needed" and a
   button that reloads the app. Their own changes stay on the phone and are
   sent once it updates. Set it back to 0 to let them in again. Raise
   `APP_PROTOCOL` (and then the minimum) whenever an older build could damage
   shared data.
2. **Set up email for sign-up confirmation.** In **Authentication → Sign In
   / Providers → Email**, keep **Confirm email** on. Supabase's built-in
   sender is limited to a few emails an hour and only to your team, so under
   **Authentication → Emails → SMTP Settings** enable **custom SMTP** with a
   provider such as Resend (verify your sending domain, then use the SMTP
   host, port, username and API key). Under **Authentication → URL
   Configuration** set the **Site URL** and add it to **Redirect URLs**
   (the app address, e.g. `https://calmeddy.github.io/aisle-wise/`).
   Sign-up then shows "check your email", and the sheet can resend the link.
3. **Point the app at the project.** Put the **Project URL** and **anon
   public** key in `.env.production` as `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY`, or set the GitHub Variables above.
4. **Redeploy.** Push to `main`, or Actions → **Deploy to GitHub Pages** →
   **Run workflow**.

For local development, put the same two values in `.env.local` as
`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

Forgotten passwords: **Forgot your password?** on the sign-in form emails a
reset link (this needs the email setup in step 2). The link brings the person
back to the app signed in, and the household sheet opens on **Choose a new
password**. Passwords need at least 8 characters (the app enforces it; you can
also raise **Minimum password length** in Supabase under **Authentication →
Sign In / Providers → Email**). Some email programs open links in the
background, which uses them up; the app then says the link expired and the
person can ask for a new one. You can delete old accounts under
**Authentication → Users**.


## Run it

```bash
npm install
npm run dev      # open the "Network" URL on your phone (same Wi-Fi)
npm test         # routing, matching, sharing, sync and database-rule tests
npm run build    # static files in dist/ – host anywhere (GitHub Pages, Netlify…)
npm run e2e      # browser tests on a phone-sized screen (after npm run build;
                 # first time: npx playwright install chromium)
```

The browser tests live in `e2e/`. GitHub Actions runs them, with the unit tests,
before every deploy and on pull requests.

On the phone, use **Share → Add to Home Screen** (iOS) or **Install app**
(Android) to run it full-screen like a native app. It keeps working with poor
signal inside the store.

## Project layout

```
src/core/types.ts                 Layout, shelf, area and list item types
src/core/categories.ts            Starter categories and grocery items
src/core/catalog.ts               Master list lookups: name matching and suggestions
src/core/demoLayout.ts            Example store
src/core/geometry.ts              Shelf/area shapes and pick-up spots
src/core/migrate.ts               Converting old aisles to shelves
src/core/build.ts                 Build mode: growing the map from where you shop
src/core/floor.ts                 Walkable grid and walking distances
src/core/locate.ts                Grocery item → spot in a store
src/core/route.ts                 Route planning (shortest walk)
src/core/stock.ts                 Stocking shelves by hand: drops, swaps, what it means for items
src/core/validate.ts              Layout warnings
src/components/ShoppingView.tsx   Shopping list with suggestions and drag-and-drop
src/components/ItemsView.tsx      Grocery items and categories editor
src/components/LayoutEditor.tsx   Store layout editor
src/components/StoreMap.tsx       Store map used by both
src/components/StockEditor.tsx    Stock shelves: category tray, drag and tap onto the map
src/components/ListShareSheet.tsx Sharing one list: household switch or a copy
src/components/ShareSheets.tsx    Copy-link and import screens
src/core/share.ts                 Packing lists/stores into links, and importing them
src/sync/engine.ts                Household sync: sending and receiving changes
src/sync/supabase.ts              Supabase connection
src/sync/useHousehold.ts          Sign-in, households, running the sync
src/components/HouseholdSheet.tsx Household screen
supabase/migrations/              Database tables and access rules
```

## Ideas for next steps

- **Track past purchases (done)** – clearing the cart saves one purchase per
  product (what, how many, price, store, date; `src/core/purchases.ts`),
  synced with the household as `purchase` docs (run the
  `20261127000000_purchases` migration on Supabase; older setups keep working
  but history stays on the phone until it's applied). The add box has a
  collapsible **Buy again** section with Due now (past the usual buying
  rhythm), Often bought and Last trip, using the same rows as search results.
  Ideas still open: a "last bought / every ~N days" line on the Items tab, and
  history by store.
- **Universal cart (done)** – the cart is one shared cart: anything checked
  off on any list is in it, and Clear cart empties it for every list.
- **Automatic indoor location** – GPS isn't accurate inside buildings.
  Options: Bluetooth beacons per aisle (needs a native wrapper such as
  Capacitor), scanning a QR code on each aisle sign, or a store's own API.
  Anything that produces a `Point` can drive the existing re-planning.

## Live app (beta weblink)

Until a downloadable build is ready, share this GitHub Pages link — anyone
can open it in a browser or install it to their home screen:

https://calmeddy.github.io/aisle-wise/

- **On your own:** lists and stores stay on that phone/browser (localStorage).
  Use **Share** to send a one-off copy of a list or map as a link.
- **With a household:** tap **Share** on a list and switch on **Share with
  household**, create an account or sign in, then create or join a household
  for live sync of that list across phones.

Every push to `main` is tested, built and published to that URL.

## Wording guide

Use the same word for the same thing everywhere (screens, toasts, labels):

- **Not sold here** – an item the store doesn't stock (not "not available", "not here").
- **Remove** takes something off a list (the item stays in your grocery items).
  **Delete** erases the thing itself: a list, store, category or grocery item.
- **Place** is where an item is in the store ("No place yet", "Change place").
  **Aisle / department…** is how you describe it in words. A shelf or area is a
  map object, and "location" is only the phone's GPS.
- **Add** puts something on a list. **Got it** means it's in your cart now.
- **Edit map** opens the map editor. **Undo** reverses the last change
  (**Undo step** in the aisle brush).

## Closing and undoing (the same everywhere)

- **Closing:** every window closes the same three ways: the ✕ in its corner, a tap outside it (sheets), or **Escape**.
  Escape closes one layer at a time (`src/components/Dismiss.tsx`). Nothing waits for an answer: closing a question is "not now".
- **Done vs ✕:** an *editing mode* (Edit map, the section editor, Stock shelves, resizing, renumbering, Fix part) has a green-tinted
  bar with **Done** (a ✓ button, always top right): changes are saved as you go and Done just leaves the mode. A *window* that only
  shows or asks something (help, an item's options, the saved-items card) has only a ✕. `DoneButton` is the one Done.
- **Undo:** a change that can be undone shows a small notice with **Undo**. It lets taps through to the app underneath (only its
  own buttons catch a tap) and goes away by itself after a few seconds; questions stay until answered or closed.

## Touch and scrolling

On a phone a finger that drags something must not also scroll the page, or the browser takes the touch
over and the drag dies. Three layers keep that from happening (`src/touchGuard.ts`, `src/styles.css`):

- **While a map is being edited** (a Shop-map tool, the door step, Edit map, Stock shelves) the map has
  `touch-action: none`, so a finger on it edits it. Scroll the page from outside the map.
- **While anything is being dragged** (an item off the list, a shelf, a section, a chip) a scroll lock is
  held for as long as the finger is down. Anything that captures a pointer takes it automatically; drags that
  follow the pointer on the window call `lockScrollWhilePointerDown`. The lock can't outlive the touch.
- **Holding a list row** (about half a second) lifts it to drop on the map; the row's name works for this
  too, and a short tap on it still renames.

## What stays on a shelf (sections and saved items)

A shelf's sections are one of two kinds, marked in the section editor: **Pinned** (set on the shelf by you: it stays whatever is
saved there) and **While stocked** (made by putting an item on the shelf: it goes when the last item of its kind does). Tapping the
mark switches a section between them (`Place.auto`).

- Removing a section never removes its saved items. They go to the section on the same shelf for their kind, else the section
  beside it, else (a shelf left with no sections) the shelf takes their categories as sections that last while they do. Items
  with no category list under a "No category" section.
- Items sort themselves into the right section **on their own shelf only**; nothing moves between shelves automatically.
- A section is for a top category (Dairy & Eggs): a Milk is in place there and gets no chip. Only items shelved on a section of
  another kind show under it (dashed), tagged with what they are.
- The rules live in `src/core/shelf.ts` (`settleShelves`, run by `App.tsx` whenever stores or items change).
- Items on a list with no place in a store go on the section for their kind once, when a shelf set by hand has one (Wine on Beer &
  Wine, Fresh Herbs on Produce; `homeItems`). An item taken off a shelf is not put back (`Product.homed`). Shelves the map only
  guesses (`guess`) or built and nobody changed still guess (≈). The "Drop these items on the map" list is what is still unplaced.
- The section editor's header button lists every saved item by section in the same card as a section's own list.
