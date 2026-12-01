import { footprint, parseExactKey, runsAlongX } from './geometry';
import { placeIdOf } from './holdings';
import { stocks, type ParentFn, parentOf } from './taxonomy';
import type { ChipChoice } from './chips';
import type { Place, Product, StoreLayout, Temp } from './types';

/**
 * Stocking the map by hand, on the map: what the shopper does with a category (dropping it on a shelf, moving a
 * section to another shelf, taking one off) as a change to the stack of categories along a shelf or across an area.
 *
 * Everything here works on the store as the app reads it (see holdings.ts): a place's `categories` are the sections
 * as drawn, including ones learned from the items put there. A change writes the whole stack back as set by hand
 * (and puts what it took out in `hides`, so items of it don't bring it back): what you see is what you get.
 */

/** Where a drop lands on a place: on a section (it takes the section's place) or between sections. */
export type Drop =
  | { kind: 'replace'; index: number }
  | { kind: 'insert'; index: number };

/** What to change on a place. Passed to `updatePlace`; `guess: undefined` says the map no longer guesses it. */
export interface StockPatch {
  categories: string[];
  hides: string[];
  temp?: Temp;
  guess?: undefined;
}

/** How far along a place (0 at its start, 1 at its end) a map position is: down a shelf stood up, across one lying down. */
export function alongPlace(place: Place, x: number, y: number): number {
  const f = footprint(place);
  const t = runsAlongX(place) ? (x - f.x) / f.w : (y - f.y) / f.h;
  return Math.min(1, Math.max(0, t));
}

/** Squares along a place. */
export const lengthOf = (place: Place): number => {
  const f = footprint(place);
  return runsAlongX(place) ? f.w : f.h;
};

/** Each section's span along its place (0–1), as drawn: from where its items were found, or equal shares. */
export function spansOf(place: Place): { categoryId: string; from: number; to: number }[] {
  const n = place.categories.length;
  return place.sections ?? place.categories.map((categoryId, i) => ({ categoryId, from: i / n, to: (i + 1) / n }));
}

/** How close to a boundary a drop counts as "between" (squares), and at most this share of a section. */
const EDGE_SQUARES = 1.4;
const EDGE_SHARE = 0.3;

/**
 * What a drop at `t` along a place means: over the middle of a section it takes that section's place; near where two
 * sections meet, or at either end, it goes in between. An empty place takes it as its first section.
 */
export function dropAt(place: Place, t: number): Drop {
  const spans = spansOf(place);
  if (!spans.length) return { kind: 'insert', index: 0 };
  const len = Math.max(1, lengthOf(place));
  let i = spans.findIndex((s) => t < s.to);
  if (i < 0) i = spans.length - 1;
  const s = spans[i];
  const edge = Math.min(EDGE_SQUARES / len, (s.to - s.from) * EDGE_SHARE);
  if (t - s.from < edge) return { kind: 'insert', index: i };
  if (s.to - t < edge) return { kind: 'insert', index: i + 1 };
  return { kind: 'replace', index: i };
}

/** The section a position is over (even near an edge), if the place has any. */
export function sectionIndexAt(place: Place, t: number): number | undefined {
  const spans = spansOf(place);
  if (!spans.length) return undefined;
  const i = spans.findIndex((s) => t < s.to);
  return i < 0 ? spans.length - 1 : i;
}

/** The change that makes `stack` what a place stocks, taking out what's no longer there. */
export function patchFor(place: Place, stack: string[], temp?: Temp): StockPatch {
  const kept = new Set(stack);
  const gone = place.categories.filter((c) => !kept.has(c));
  const hides = [...(place.hides ?? []).filter((h) => !kept.has(h)), ...gone.filter((c) => !(place.hides ?? []).includes(c))];
  return { categories: stack, hides, ...(temp && !place.temp && { temp }), guess: undefined };
}

/** A stack with `ids` put at a drop (over a section, or in between). One already in the stack comes out of its old place. */
function stackWith(stack: readonly string[], drop: Drop, ids: readonly string[]): string[] {
  const i = drop.index;
  const next = [...stack.slice(0, i), ...ids, ...stack.slice(i + (drop.kind === 'replace' ? 1 : 0))];
  return next.filter((c, k) => (k >= i && k < i + ids.length) || !ids.includes(c));
}

/**
 * Puts categories on a place: in the place of the section dropped on, or in between. One that's already on the
 * place moves (it isn't on it twice).
 */
export function putOn(place: Place, drop: Drop, ids: readonly string[], temp?: Temp): StockPatch {
  return patchFor(place, stackWith(place.categories, drop, ids), temp);
}

/** Takes the section at `index` off a place. */
export function takeOff(place: Place, index: number): StockPatch {
  return patchFor(place, place.categories.filter((_, i) => i !== index));
}

/** What moving a section does to the places involved: the changes by place id. */
export type Moved = Record<string, StockPatch>;

/**
 * Picks up a section and puts it down on a place (the same place, to reorder). On a section it swaps with it, so
 * nothing is lost; between sections it moves there.
 */
export function moveSection(from: Place, index: number, to: Place, drop: Drop): Moved {
  const id = from.categories[index];
  if (id === undefined) return {};
  if (from.id === to.id) {
    const stack = [...from.categories];
    if (drop.kind === 'replace') {
      if (drop.index === index) return {};
      [stack[index], stack[drop.index]] = [stack[drop.index], stack[index]];
      return { [from.id]: patchFor(from, stack) };
    }
    // Between: it moves there (not a move to where it already is).
    if (drop.index === index || drop.index === index + 1) return {};
    return { [from.id]: putOn(from, drop, [id]) };
  }
  if (drop.kind === 'replace') {
    // Swap with the section dropped on.
    const other = to.categories[drop.index];
    return {
      [from.id]: patchFor(from, stackWith(from.categories, { kind: 'replace', index }, other === undefined ? [] : [other])),
      [to.id]: putOn(to, drop, [id]),
    };
  }
  return { [from.id]: takeOff(from, index), [to.id]: putOn(to, drop, [id]) };
}

/** A section's drop as words: "Cereal replaces Canned Soup", "Cereal goes after Pasta". */
export function describeDrop(place: Place, drop: Drop, names: (id: string) => string, what: string): string {
  const here = place.label || (place.kind === 'shelf' ? 'this shelf' : 'this area');
  if (drop.kind === 'replace') return `${what} replaces ${names(place.categories[drop.index])}`;
  if (!place.categories.length) return `${what} goes on ${here}`;
  if (drop.index <= 0) return `${what} goes before ${names(place.categories[0])}`;
  return `${what} goes after ${names(place.categories[drop.index - 1])}`;
}

/** The places that stock a chip's categories (all of them), by id. */
export function placesStocking(layout: StoreLayout, choice: Pick<ChipChoice, 'categories'>): Place[] {
  if (!choice.categories.length) return [];
  return layout.places.filter((p) => choice.categories.every((c) => stocks(p.categories, c)));
}

/**
 * Items saved on a place (anywhere on it) whose kind it no longer stocks after a change: they'd stay on a shelf of
 * something else. Not those that are still stocked there, nor ones only answered by an aisle (their answer stands).
 */
export function strandedOn(
  layoutId: string,
  place: Place,
  next: readonly string[],
  products: readonly Product[],
  parent: ParentFn = parentOf,
): Product[] {
  const removed = place.categories.filter((c) => !next.includes(c));
  if (!removed.length) return [];
  return products.filter((p) => {
    const key = p.locations?.[layoutId];
    if (!key || !p.categoryId || placeIdOf(key) !== place.id) return false;
    return stocks(removed, p.categoryId, parent) && !stocks(next, p.categoryId, parent);
  });
}

/** Where along a place an item was saved (0–1), if it's saved at an exact spot there. */
export function savedAlong(place: Place, key: string): number | undefined {
  const exact = parseExactKey(key);
  if (!exact || exact.placeId !== place.id) return undefined;
  return place.kind === 'shelf' || runsAlongX(place) ? exact.spot.u : exact.spot.v;
}

/**
 * An item put on a section of something else ("cereal" on the canned soup): the section it'd change, if the place
 * doesn't stock its kind anywhere.
 */
export function mismatchAt(place: Place, t: number, kind: string | undefined, parent: ParentFn = parentOf): { index: number; was: string } | undefined {
  if (!kind || !place.categories.length || place.display) return undefined;
  if (stocks(place.categories, kind, parent)) return undefined;
  const index = sectionIndexAt(place, t);
  return index === undefined ? undefined : { index, was: place.categories[index] };
}

/** What to offer when an item is saved on a section of another kind. */
export interface RestockOffer {
  /** The section it would change, and what it was. */
  index: number;
  was: string;
  /** The change that adds a section of the item's kind beside the one it was put on. */
  patch: StockPatch;
}

/**
 * An item of `kind` saved at spot `key` (on the place as the app reads it, before the item was put there): the offer
 * to add a section of its kind next to that one, when the spot is an exact one on a section of something else. The
 * section it was put on stays; the item shows there as a chip until the offer is taken.
 */
export function restockOffer(place: Place, key: string, kind: string | undefined, parent: ParentFn = parentOf): RestockOffer | undefined {
  const t = savedAlong(place, key);
  const m = t === undefined || !kind ? undefined : mismatchAt(place, t, kind, parent);
  return m && kind ? { ...m, patch: putOn(place, { kind: 'insert', index: m.index + 1 }, [kind]) } : undefined;
}
