/**
 * The getting-started tour and checklist: what step a first-time user is on,
 * and what's left to try. Pure, so it can be tested without the screen.
 *
 * The tour is a short run of coach cards on the Shop screen (add three things,
 * see them sorted, tick one off). The checklist stays afterwards until it's
 * dismissed. People who already use the app never see either.
 */

export type TourStep = 'add' | 'sorted' | 'gotit' | 'done';

export interface TourState {
  /** The step being shown; unset: no tour (it's over, skipped, or this person was here before). */
  step?: TourStep;
  /** The tour was offered to this person (a first-time user, or they asked for it from the menu). */
  started?: boolean;
  /** The checklist is hidden. */
  checklistDismissed?: boolean;
}

/** What the tour looks at. */
export interface TourContext {
  /** Things on the list being shopped (not checked off). */
  toBuy: number;
  /** Things checked off (in the cart). */
  inCart: number;
}

/** Things to tap in the "add three things" step. */
export const STARTER_ITEMS = ['Milk', 'Bread', 'Bananas', 'Eggs'];
/** How many things the first step asks for. */
export const FIRST_ITEMS = 3;

/** A first-time user: nothing saved yet (the same test the welcome screen uses). */
export function isFirstVisit(has: (key: string) => boolean): boolean {
  return !has('aw.welcomed') && !['aw.items', 'aw.products', 'aw.layouts'].some(has);
}

/** The state a person starts with: first-timers get the tour, everyone else none. */
export function initialTour(firstVisit: boolean): TourState {
  return firstVisit ? {} : { checklistDismissed: true };
}

/** Starts the tour (after the welcome screen, or from the menu). */
export const startTour = (s: TourState): TourState => ({ ...s, step: 'add', started: true, checklistDismissed: false });
/** Ends the tour but keeps the checklist. */
export const endTour = (s: TourState): TourState => ({ ...s, step: undefined });

/** The step after doing what the current one asks, if the screen shows it's done. */
export function advance(step: TourStep | undefined, ctx: TourContext): TourStep | undefined {
  switch (step) {
    case 'add': return ctx.toBuy + ctx.inCart >= FIRST_ITEMS ? 'sorted' : 'add';
    case 'gotit': return ctx.inCart > 0 ? 'done' : 'gotit';
    default: return step;
  }
}

export interface ChecklistItem {
  id: 'store' | 'items' | 'trip' | 'confirm' | 'household';
  text: string;
  done: boolean;
  /** Only worth showing after a first trip. */
  afterTrip?: boolean;
}

export interface ChecklistContext {
  /** The person has a store of their own (not just the sample). */
  ownStore: boolean;
  /** Things ever put on a list. */
  itemsAdded: number;
  /** Trips finished (carts cleared). */
  trips: number;
  /** Items whose place the person confirmed or said. */
  placesKnown: number;
  /** Sharing with a household is set up. */
  inHousehold: boolean;
  /** The app can sync households at all. */
  householdAvailable: boolean;
}

/** What's left to try, in order. The household step only appears when it's available. */
export function checklist(c: ChecklistContext): ChecklistItem[] {
  const items: ChecklistItem[] = [
    { id: 'store', text: 'Add your own store', done: c.ownStore },
    { id: 'items', text: 'Add three things you need', done: c.itemsAdded >= FIRST_ITEMS },
    { id: 'trip', text: 'Tick things off as you shop, then finish the trip', done: c.trips > 0 },
    { id: 'confirm', text: 'Confirm where a few things are (tap ≈)', done: c.placesKnown >= 3, afterTrip: true },
  ];
  if (c.householdAvailable) items.push({ id: 'household', text: 'Share a list with your household', done: c.inHousehold, afterTrip: true });
  return items;
}

/** Sharing and household tools wait until the basics have been used (people who were here before always see them). */
export function showSharing(s: TourState, trips: number): boolean {
  return !s.started || trips > 0 || s.step === 'done' || !!s.checklistDismissed;
}
