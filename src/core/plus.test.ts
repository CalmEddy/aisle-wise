import { describe, expect, it } from 'vitest';
import { numberNewAisle, plusPlans } from './plus';
import { syncAisles } from './aisles';
import type { Area, AisleLabel, Shelf, StoreLayout } from './types';

const v = (id: string, x: number, label = id, y = 6, length = 10): Shelf => ({ kind: 'shelf', id, label, x, y, orientation: 'vertical', length, categories: [] });
const aisle = (id: string, label: string, x: number, w = 2): AisleLabel => ({ id, label, x, y: 6, w, h: 10 });
const store = (places: StoreLayout['places'], aisles: AisleLabel[] = [], extra: Partial<StoreLayout> = {}): StoreLayout =>
  syncAisles({ id: 's', name: 'S', width: 40, height: 30, entrance: { x: 2, y: 29 }, checkout: { x: 20, y: 29 }, places, aisles, ...extra });
const plan = (l: StoreLayout, src: Parameters<typeof plusPlans>[1], side: string) => plusPlans(l, src).find((p) => p.side === side);

describe('plus handles', () => {
  // 3L | aisle 1 | 3R   (a lone aisle, numbered)
  const one = store([v('a', 10, '1L'), v('b', 13, '1R')], [aisle('x', 'Aisle 1', 11)]);

  it('a shelf has a handle on each side that has room: new aisle across, carried on past a passage at the ends', () => {
    // 'b' has its own aisle on the left and no room above it.
    expect(plusPlans(one, { kind: 'shelf', id: 'b' }).map((p) => p.side).sort()).toEqual(['down', 'right']);
    const roomy = store([v('a', 10, '1L', 14), v('b', 13, '1R', 14)], [{ ...aisle('x', 'Aisle 1', 11), y: 14 }]);
    expect(plusPlans(roomy, { kind: 'shelf', id: 'a' }).map((p) => p.side).sort()).toEqual(['left', 'up']);
  });

  it('beside a shelf: a new shelf and walkway, numbered from the aisle next to it, labelled on from the shelf', () => {
    const p = plan(one, { kind: 'shelf', id: 'b' }, 'right')!;
    expect(p.shelves.map((s) => [s.x, s.label])).toEqual([[16, '2R']]);
    expect(p.aisle).toMatchObject({ rect: { x: 14, w: 2, y: 6, h: 10 }, label: 'Aisle 2' });
  });

  it('back past the first aisle is a question (the numbers might run either way)', () => {
    const p = plan(one, { kind: 'shelf', id: 'a' }, 'left')!;
    expect(p.shelves[0].x).toBe(7);
    expect(p.aisle?.label).toBeUndefined();
    expect(p.ask).toEqual(['Aisle 2']);
  });

  it('knows which way numbers run in a row, and continues that way from either end', () => {
    const l = store([v('a', 10), v('b', 13), v('c', 16), v('d', 19)], [aisle('x', 'Aisle 4', 11), aisle('y', 'Aisle 5', 17)]);
    expect(numberNewAisle(l, l.aisles![1], 1)).toEqual({ label: 'Aisle 6' });
    expect(numberNewAisle(l, l.aisles![0], -1)).toEqual({ label: 'Aisle 3' });
    const down = store([v('a', 10), v('b', 13), v('c', 16), v('d', 19)], [aisle('x', 'Aisle 5', 11), aisle('y', 'Aisle 4', 17)]);
    expect(numberNewAisle(down, down.aisles![1], 1)).toEqual({ label: 'Aisle 3' });
    expect(numberNewAisle(down, down.aisles![0], -1)).toEqual({ label: 'Aisle 6' });
  });

  it('asks when the next number is taken or below one', () => {
    const l = store([v('a', 10), v('b', 13), v('c', 16), v('d', 19)], [aisle('x', 'Aisle 1', 11), aisle('y', 'Aisle 2', 17)]);
    expect(numberNewAisle(l, l.aisles![0], -1).ask).toBeTruthy();
    expect(numberNewAisle(l, l.aisles![0], -1).label).toBeUndefined();
  });

  it('a side with something there has no handle', () => {
    const l = store([v('a', 10), v('b', 13), v('c', 16)], [aisle('x', 'Aisle 1', 11)]);
    expect(plan(l, { kind: 'shelf', id: 'b' }, 'right')).toBeUndefined();
  });

  it('from an aisle: sides make a new aisle beyond its outer shelf; its ends carry the same aisle on past a passage', () => {
    const side = plan(one, { kind: 'aisle', id: 'x' }, 'right')!;
    expect(side.shelves[0].x).toBe(16);
    expect(side.aisle?.label).toBe('Aisle 2');
    const end = plan(one, { kind: 'aisle', id: 'x' }, 'down')!;
    expect(end.shelves.map((s) => [s.x, s.y, s.label])).toEqual([[10, 18, '1L'], [13, 18, '1R']]);
    expect(end.stretch).toEqual({ id: 'x', add: { x: 11, w: 2, y: 16, h: 12 } });
  });

  it('a double shelf: a new pair', () => {
    const l = store([v('a', 10), v('b', 11), v('c', 14), v('d', 15)], [aisle('x', 'Aisle 1', 12)]);
    expect(plan(l, { kind: 'shelf', id: 'd' }, 'right')!.shelves.map((s) => s.x)).toEqual([18, 19]);
  });

  it('an area gets a new area of the same size a square away, on each side that is clear', () => {
    const area: Area = { kind: 'area', id: 'ar', label: 'Bakery', x: 10, y: 10, w: 6, h: 4, categories: [] };
    const l = store([area, { ...area, id: 'ar2', x: 17, y: 10 }]);
    const sides = plusPlans(l, { kind: 'area', id: 'ar' });
    expect(sides.map((p) => p.side).sort()).toEqual(['down', 'left', 'up']);
    expect(sides.find((p) => p.side === 'down')!.area).toEqual({ x: 10, y: 15, w: 6, h: 4 });
  });
});
