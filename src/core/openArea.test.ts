import { describe, expect, it } from 'vitest';
import { planOpenArea, startOpenRect, clampOpenRect } from './openArea';
import { footprint } from './geometry';
import type { Place, Shelf, StoreLayout } from './types';

const shelf = (id: string, x: number, y: number, length: number): Shelf => ({ kind: 'shelf', id, label: id, orientation: 'vertical', x, y, length, categories: [] });
const store = (places: StoreLayout['places']): StoreLayout => ({
  id: 'l', name: 'S', width: 20, height: 20, entrance: { x: 10, y: 19 }, checkout: { x: 15, y: 19 }, places,
} as StoreLayout);
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('planOpenArea', () => {
  it('puts the area on free floor without touching anything', () => {
    const l = store([shelf('a', 2, 2, 10)]);
    const r = planOpenArea(l, [], { x: 10, y: 10, w: 3, h: 2 });
    expect(r.cut).toBe(0);
    expect(r.layout.places).toHaveLength(2);
    expect(footprint(r.area)).toEqual({ x: 10, y: 10, w: 3, h: 2 });
    expect(r.spotKey.startsWith(r.area.id)).toBe(true);
  });

  it('cuts the shelves under it', () => {
    const l = store([shelf('a', 5, 2, 12)]);
    const r = planOpenArea(l, [], { x: 4, y: 7, w: 3, h: 2 });
    expect(r.cut).toBe(1);
    const shelves = r.layout.places.filter((p) => p.kind === 'shelf');
    expect(shelves.length).toBe(2);
    for (const s of shelves) expect(overlap(footprint(s), footprint(r.area))).toBe(false);
  });

  it('slides another area aside', () => {
    const other = { kind: 'area', id: 'o', label: 'O', x: 8, y: 8, w: 3, h: 3, categories: [] } satisfies Place;
    const r = planOpenArea(store([other]), [], { x: 8, y: 8, w: 3, h: 2 });
    const o = r.layout.places.find((p) => p.id === 'o')!;
    expect(overlap(footprint(o), footprint(r.area))).toBe(false);
    expect(r.moved).toBe(1);
  });

  it('stays inside the store', () => {
    expect(clampOpenRect(store([]), { x: 19, y: -3, w: 3, h: 2 })).toEqual({ x: 17, y: 0, w: 3, h: 2 });
  });

  it('starts on free floor', () => {
    const l = store([shelf('a', 9, 8, 6)]);
    const r = startOpenRect(l);
    expect(l.places.some((p) => overlap(footprint(p), r))).toBe(false);
  });
});
