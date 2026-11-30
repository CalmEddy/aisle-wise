import type { Catalog } from './catalog';
import { footprint } from './geometry';
import type { Place, Product, StoreLayout } from './types';

/**
 * Where a kind of thing could be on a store's map: the shelves and areas that stock it, so the
 * place picker can number them and say "is it one of these?" before anyone taps around.
 */
export interface KindHome {
  place: Place;
  /** The spot key to save for it: the place's section for that kind (`placeId:categoryId`), or the place. */
  key: string;
}

/** The most homes shown at once. */
export const MAX_HOMES = 6;

/**
 * The places stocking any of these categories, likeliest first, at most `max`, then in reading order
 * (top to bottom, left to right) so the numbers on the map make sense.
 */
export function kindHomes(layout: StoreLayout, catalog: Catalog, categoryIds: readonly string[], max = MAX_HOMES): KindHome[] {
  const seen = new Map<string, KindHome>();
  for (const cat of categoryIds) {
    const top = catalog.topOf(cat);
    for (const place of catalog.homesOf(layout.places, cat)) {
      if (seen.has(place.id)) continue;
      // The section for the kind (as locate does): the category's top if the place lists it, else the category itself.
      const section = place.categories.includes(top) ? top : place.categories.includes(cat) ? cat : undefined;
      seen.set(place.id, { place, key: section ? `${place.id}:${section}` : place.id });
    }
  }
  return [...seen.values()].slice(0, max).sort((a, b) => {
    const fa = footprint(a.place);
    const fb = footprint(b.place);
    return fa.y - fb.y || fa.x - fb.x;
  });
}

/**
 * The item with its place at a store saved (undoing "unknown here"), or, with no key, back to Automatic.
 * One place for what the Items editor and the Items list do when a place is picked.
 */
export function withSavedPlace(p: Product, layoutId: string, key: string | undefined): Product {
  const locations = { ...p.locations };
  if (key) locations[layoutId] = key;
  else delete locations[layoutId];
  const next: Product = { ...p, locations };
  const clearedAt = (p.clearedAt ?? []).filter((id) => id !== layoutId);
  if (clearedAt.length) next.clearedAt = clearedAt;
  else delete next.clearedAt;
  if (p.mapClues?.[layoutId]) {
    const { [layoutId]: _m, ...mapClues } = p.mapClues;
    void _m;
    if (Object.keys(mapClues).length) next.mapClues = mapClues;
    else delete next.mapClues;
  }
  return next;
}
