/**
 * The getting-started tour and checklist: what step a first-time user is on,
 * and what's left to try. Pure, so it can be tested without the screen.
 *
 * The tour is a short run of coach cards on the Shop screen (add three things,
 * see them sorted, tick one off). The checklist stays afterwards until it's
 * dismissed. People who already use the app never see either.
 */

export type TourStep = 'add' | 'amounts' | 'tools' | 'sorted' | 'gotit' | 'done';

/**
 * Which way in: "make a list" learns the list tools first (on the Lists tab),
 * then goes shopping; "shopping now" adds a few things and goes straight to the
 * Shop screen.
 */
export type TourTrack = 'make' | 'shop';

/** The steps of each track, in order. */
export const TRACKS: Record<TourTrack, TourStep[]> = {
  make: ['add', 'amounts', 'tools', 'sorted', 'gotit', 'done'],
  shop: ['add', 'sorted', 'gotit', 'done'],
};

/** Steps that happen on the Lists tab (the rest are on Shop; "add" works on either). */
export const LISTS_STEPS: TourStep[] = ['amounts', 'tools'];

export interface TourState {
  /** The step being shown; unset: no tour (it's over, skipped, or this person was here before). */
  step?: TourStep;
  track?: TourTrack;
  /** The tour was offered to this person (a first-time user, or they asked for it from the menu or Help). */
  started?: boolean;
  /** A first-time user: sharing tools wait until they've used the basics. (Not set for people who restart the tour from Help.) */
  fresh?: boolean;
  /** The checklist is folded up to one line (tap it to open). */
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
  return firstVisit ? { fresh: true } : { checklistDismissed: true };
}

/** Starts the tour (after the welcome screen, or from Help). */
export const startTour = (s: TourState, track: TourTrack = 'make'): TourState => ({ ...s, step: 'add', track, started: true, checklistDismissed: false });
/** Ends the tour but keeps the checklist. */
export const endTour = (s: TourState): TourState => ({ ...s, step: undefined });

/** The step after this one on the person's track. */
export function nextStep(step: TourStep, track: TourTrack = 'make'): TourStep | undefined {
  const order = TRACKS[track];
  const i = order.indexOf(step);
  return i >= 0 && i < order.length - 1 ? order[i + 1] : undefined;
}

/** Where the person is on their track ("2 of 6"). */
export function progress(step: TourStep, track: TourTrack = 'make'): { at: number; of: number } {
  const order = TRACKS[track];
  return { at: Math.max(0, order.indexOf(step)) + 1, of: order.length };
}

/** The step after doing what the current one asks, if the screen shows it's done (the other steps wait for Next). */
export function advance(step: TourStep | undefined, track: TourTrack | undefined, ctx: TourContext): TourStep | undefined {
  switch (step) {
    case 'add': return ctx.toBuy + ctx.inCart >= FIRST_ITEMS ? nextStep('add', track) : 'add';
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
  return !s.fresh || trips > 0 || s.step === 'done' || !!s.checklistDismissed;
}
