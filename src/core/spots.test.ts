import { describe, expect, it } from 'vitest';
import { footprint } from './geometry';
import { areaSpots, AREA_SIZES, freeSpots, MAX_SPOTS } from './spots';
import type { Place, Rect, StoreLayout } from './types';

const empty = (w = 30, h = 24): StoreLayout => ({ id: 's', name: 'S', width: w, height: h, places: [], entrance: { x: 2, y: h - 1 }, checkout: { x: 15, y: h - 1 } });
const overlap = (a: Rect, b: Rect) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

describe('free spots for a new area', () => {
  it('offers a few spread-out spots on an empty floor, against the walls', () => {
    const { spots, size } = areaSpots(empty());
    expect(size).toEqual(AREA_SIZES[0]);
    expect(spots.length).toBeGreaterThanOrEqual(3);
    expect(spots.length).toBeLessThanOrEqual(MAX_SPOTS);
    for (const r of spots) {
      expect(r.w).toBe(6);
      expect(r.h).toBe(4);
      expect(Math.min(r.x, r.y, 30 - (r.x + r.w), 24 - (r.y + r.h))).toBeLessThanOrEqual(2);
    }
  });

  it('keeps every spot inside the store and apart from the others', () => {
    const l = empty();
    const spots = freeSpots(l, { w: 6, h: 4 });
    for (const r of spots) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.w).toBeLessThanOrEqual(l.width);
      expect(r.y + r.h).toBeLessThanOrEqual(l.height);
    }
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(overlap(a, b), `${i}`).toBe(false)));
  });

  it('numbers them in reading order', () => {
    const spots = freeSpots(empty(), { w: 6, h: 4 });
    const sorted = [...spots].sort((a, b) => a.y - b.y || a.x - b.x);
    expect(spots).toEqual(sorted);
  });

  it('stays a square clear of shelves, areas, aisle walkways, the door and the checkout', () => {
    const shelf = (id: string, x: number): Place => ({ kind: 'shelf', id, label: id, orientation: 'vertical', x, y: 4, length: 12, categories: [] });
    const l: StoreLayout = {
      ...empty(),
      places: [shelf('a', 8), shelf('b', 14), { kind: 'area', id: 'ar', label: 'Produce', x: 0, y: 0, w: 6, h: 4, categories: ['produce'] }],
      aisles: [{ id: 'w', label: 'Aisle 1', x: 9, y: 4, w: 5, h: 12 }],
    };
    for (const r of freeSpots(l, { w: 4, h: 3 })) {
      for (const p of l.places) expect(overlap(r, { x: footprint(p).x - 1, y: footprint(p).y - 1, w: footprint(p).w + 2, h: footprint(p).h + 2 }), `${p.id}`).toBe(false);
      expect(overlap(r, l.aisles![0])).toBe(false);
      expect(overlap(r, { x: l.entrance.x - 2, y: l.entrance.y - 2, w: 5, h: 3 })).toBe(false);
      expect(overlap(r, { x: l.checkout.x - 2, y: l.checkout.y - 2, w: 5, h: 3 })).toBe(false);
    }
  });

  it('falls back to a smaller area when the floor is crowded, and to none when it is full', () => {
    // Only three free rows above the door and checkout: no room for 6 x 4, but 4 x 3 fits.
    const tight: StoreLayout = { ...empty(7, 6), entrance: { x: 1, y: 5 }, checkout: { x: 5, y: 5 } };
    const { spots, size } = areaSpots(tight);
    expect(size && size.w < 6).toBe(true);
    expect(spots.length).toBeGreaterThan(0);
    const full: StoreLayout = { ...empty(10, 8), places: [{ kind: 'area', id: 'all', label: 'Everything', x: 0, y: 0, w: 10, h: 8, categories: [] }] };
    expect(areaSpots(full)).toEqual({ spots: [], size: undefined });
  });
});
