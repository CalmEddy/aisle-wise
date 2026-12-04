import { exactKey, parseExactKey, runsAlongX } from './geometry';
import { isDisplay } from './clues';
import { placeIdOf } from './holdings';
import { autoOf, fits, groupMiddle, groupStack, sectionAt, stackOf, type Group } from './sections';
import type { ParentFn } from './taxonomy';
import type { Place, Product, StoreLayout } from './types';

/**
 * What stays on a shelf when its sections change. Sections are of two kinds: ones set on the shelf by hand (pinned: they
 * stay whatever is saved there) and ones made by putting an item on the shelf (they stay only while an item of their kind is
 * saved on them). Items are never lost by a change to the sections: they go to the section that is for their kind, else stay
 * on the nearest one, else (a shelf left with no sections) the shelf takes on their categories as sections of its own.
 *
 * Only a single shelf or area is settled at a time: items never move between places here.
 */

/** Saved at an exact spot on a place, with where along it. */
interface Spotted { product: Product; along: number; target?: Group }

const alongOf = (place: Place, key: string): number | undefined => {
  const exact = parseExactKey(key);
  if (!exact || exact.placeId !== place.id) return undefined;
  return place.kind === 'shelf' || runsAlongX(place) ? exact.spot.u : exact.spot.v;
};

const spotAt = (place: Place, t: number): string =>
  exactKey(place.id, place.kind === 'shelf' || runsAlongX(place) ? { u: t, v: 0.5 } : { u: 0.5, v: t });

/** Whether the app settles this place: shelves and areas (not tables and stands, which hold a few things this week). */
const settles = (place: Place): boolean => !isDisplay(place);

/** Sections where the items saved on a place sit now, and what to do about it. */
export interface Settle {
  /** The sections after the change. */
  groups: Group[];
  /** Product id → its new spot key, for items whose section changed. */
  moved: Record<string, string>;
}

/**
 * Settles one place: `groups` are its sections as they were, `items` the products saved on it. Returns the sections that
 * remain (empty contingent ones gone, kinds taken on when a shelf has none) and the new spots of items that changed sections.
 */
export function settlePlace(place: Place, groups: readonly Group[], products: readonly Product[], layoutId: string, parent: ParentFn): Settle {
  const spotted: Spotted[] = [];
  const loose: Product[] = [];
  for (const p of products) {
    const key = p.locations?.[layoutId];
    if (!key || placeIdOf(key) !== place.id) continue;
    const along = alongOf(place, key);
    if (along === undefined) loose.push(p); else spotted.push({ product: p, along });
  }
  const gs: Group[] = groups.map((g) => ({ ...g, ids: [...g.ids] }));
  const was = (a: number) => {
    const i = sectionAt(groups, a);
    return i === undefined ? undefined : gs[i];
  };

  // Each item goes to the section for its kind; one with no such section stays where it is.
  for (const s of spotted) {
    const home = was(s.along);
    const cat = s.product.categoryId;
    const homes = gs.filter((g) => fits(g, cat, parent));
    if (!homes.length || (home && homes.includes(home))) { s.target = home; continue; }
    const at = home ? gs.indexOf(home) : 0;
    s.target = homes.reduce((best, g) => (Math.abs(gs.indexOf(g) - at) < Math.abs(gs.indexOf(best) - at) ? g : best));
  }

  // A contingent section with nothing of its kind saved on it goes. Items that were on it move to the one beside it.
  const keeps = (g: Group) => !g.auto
    || spotted.some((s) => s.target === g && fits(g, s.product.categoryId, parent))
    || loose.some((p) => fits(g, p.categoryId, parent));
  let left = gs.filter(keeps);
  for (const s of spotted) {
    if (!s.target || left.includes(s.target)) continue;
    const from = gs.indexOf(s.target);
    s.target = [...left].sort((a, b) => Math.abs(gs.indexOf(a) - from) - Math.abs(gs.indexOf(b) - from))[0];
  }

  // A shelf left with no sections takes on the categories of what is saved on it, in the order along it.
  if (!left.length) {
    const made: Group[] = [];
    for (const s of [...spotted].sort((a, b) => a.along - b.along)) {
      const cat = s.product.categoryId;
      if (!cat) continue;
      const top = parent(cat) ?? cat;
      let g = made.find((x) => x.top === top);
      if (!g) { g = { top, ids: [top], all: true, auto: true }; made.push(g); }
      s.target = g;
    }
    for (const p of loose) {
      const cat = p.categoryId;
      const top = cat ? parent(cat) ?? cat : undefined;
      if (top && !made.some((x) => x.top === top)) made.push({ top, ids: [top], all: true, auto: true });
    }
    left = made;
    // Items with no kind go on the first section; with no sections at all they stay as they are (the shelf lists them as "No category").
    for (const s of spotted) if (!s.target && left.length) s.target = left[0];
  }

  const moved: Record<string, string> = {};
  for (const s of spotted) {
    const i = s.target ? left.indexOf(s.target) : -1;
    if (i < 0) continue;
    if (sectionAt(left, s.along) === i) continue;
    moved[s.product.id] = spotAt(place, groupMiddle(left, i));
  }
  return { groups: left, moved };
}

/** Whether two section lists stand for the same stack and the same contingent ones. */
const same = (a: readonly Group[], b: readonly Group[]) =>
  stackOf(a).join('|') === stackOf(b).join('|') && autoOf(a).join('|') === autoOf(b).join('|');

/**
 * The store with every shelf and area settled: contingent sections whose items have gone are removed, items go to the
 * section for their kind, and a shelf with no sections takes its items' kinds. Returns the same objects when nothing changed.
 */
export function settleShelves(layout: StoreLayout, products: readonly Product[], parent: ParentFn): { layout: StoreLayout; products: readonly Product[] } {
  const spots = new Map<string, string>();
  const places = layout.places.map((place) => {
    if (!settles(place)) return place;
    const before = groupStack(place.categories, parent, place.auto);
    const r = settlePlace(place, before, products, layout.id, parent);
    for (const [id, key] of Object.entries(r.moved)) spots.set(id, key);
    if (same(before, r.groups)) return place;
    const categories = stackOf(r.groups);
    const auto = autoOf(r.groups);
    // A kind the shelf takes on again is no longer one it was told to leave out.
    const hides = place.hides?.filter((h) => !categories.includes(h));
    return { ...place, categories, ...(hides && { hides }), auto: auto.length ? auto : undefined } as Place;
  });
  const placesChanged = places.some((p, i) => p !== layout.places[i]);
  if (!placesChanged && !spots.size) return { layout, products };
  return {
    layout: placesChanged ? { ...layout, places } : layout,
    products: spots.size
      ? products.map((p) => (spots.has(p.id) ? { ...p, locations: { ...p.locations, [layout.id]: spots.get(p.id)! } } : p))
      : products,
  };
}

/**
 * Items on a list with no place in this store yet go on the section for their kind, once, when a shelf has one (Wine goes
 * on the Beer & Wine section; Fresh Herbs go on Produce). Only shelves set by hand count (a map built from answers, or a shelf marked a guess, still
 * guesses), and an item the shopper took off a shelf (`homed`) is not put back. Where a kind has sections on several shelves
 * it goes on the one that already holds the most of it, else the first.
 */
export function homeItems(layout: StoreLayout, products: readonly Product[], ids: ReadonlySet<string>, parent: ParentFn): readonly Product[] {
  const locked = new Set(layout.gen?.locked ?? []);
  const homes = layout.places
    .filter((p) => settles(p) && !p.guess && (!p.id.startsWith('g-') || locked.has(p.id)))
    .map((place) => ({ place, groups: groupStack(place.categories, parent, place.auto) }))
    .filter((h) => h.groups.length);
  if (!homes.length) return products;
  const held = (placeId: string, top: string) => products.filter((p) => {
    const key = p.locations?.[layout.id];
    return key && placeIdOf(key) === placeId && p.categoryId && (parent(p.categoryId) ?? p.categoryId) === top;
  }).length;
  let changed = false;
  const next = products.map((p) => {
    const cat = p.categoryId;
    if (!cat || !ids.has(p.id) || p.locations?.[layout.id] || p.clues?.[layout.id] || p.notAt?.includes(layout.id) || p.homed?.includes(layout.id)) return p;
    const top = parent(cat) ?? cat;
    const options = homes.filter((h) => h.groups.some((g) => g.top === top));
    if (!options.length) return p;
    const best = options.reduce((a, b) => (held(b.place.id, top) > held(a.place.id, top) ? b : a));
    const index = best.groups.findIndex((g) => g.top === top);
    changed = true;
    return { ...p, locations: { ...p.locations, [layout.id]: spotAt(best.place, groupMiddle(best.groups, index)) }, homed: [...(p.homed ?? []), layout.id] };
  });
  return changed ? next : products;
}
