import { describe, expect, it } from 'vitest';
import { setupSteps } from './checklist';
import { numberWalkways, unlabeledWalkways } from './aisles';
import type { Shelf, StoreLayout } from './types';

const v = (id: string, x: number, categories: string[] = [], y = 4): Shelf => ({ kind: 'shelf', id, label: id, x, y, orientation: 'vertical', length: 10, categories });
const store = (places: StoreLayout['places'], extra: Partial<StoreLayout> = {}): StoreLayout =>
  ({ id: 's', name: 'S', width: 30, height: 24, entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 }, places, ...extra });
const get = (l: StoreLayout, id: string) => setupSteps(l).find((s) => s.id === id)!;

describe('setup checklist', () => {
  it('an empty store: nothing drawn, later steps wait', () => {
    const l = store([]);
    expect(setupSteps(l).map((s) => [s.id, s.done])).toEqual([['door', true], ['aisles', false], ['numbers', false], ['stocked', false]]);
    expect(get(l, 'numbers').blocked).toBe(true);
    expect(get(l, 'stocked').blocked).toBe(true);
  });

  it('the door step is waiting only while the first-time door step is', () => {
    expect(get(store([], { gen: { enabled: true, entrance: 'left', locked: [], setup: 'entrance' } as never }), 'door').done).toBe(false);
    expect(get(store([], { gen: { enabled: true, entrance: 'left', locked: [] } as never }), 'door').done).toBe(true);
  });

  it('finds walkways with no number, in numbering order, and shows them', () => {
    const l = store([v('a', 3), v('b', 6), v('c', 9), v('d', 12)]);
    const w = unlabeledWalkways(l);
    expect(w.map((r) => r.x)).toEqual([4, 7, 10]);
    expect(get(l, 'aisles').done).toBe(true);
    expect(get(l, 'numbers')).toMatchObject({ done: false, text: '3 aisles without a number.' });
    expect(get(l, 'numbers').show?.walkways).toHaveLength(3);
  });

  it('numbering them is one change, Aisle 1, 2…, and then the step is done', () => {
    const l = store([v('a', 3), v('b', 6), v('c', 9), v('d', 12)]);
    const n = numberWalkways(l, unlabeledWalkways(l));
    expect((n.aisles ?? []).map((a) => [a.label, a.x])).toEqual([['Aisle 1', 4], ['Aisle 2', 7], ['Aisle 3', 10]]);
    expect(get(n, 'numbers').done).toBe(true);
    // Continues after the ones already there.
    const more = numberWalkways(store([v('a', 3), v('b', 6)], { aisles: [{ id: 'x', label: 'Aisle 1', x: 20, y: 4, w: 1, h: 10 }] }), [{ x: 4, y: 4, w: 2, h: 10 }]);
    expect(more.aisles!.map((a) => a.label).sort()).toEqual(['Aisle 1', 'Aisle 2']);
  });

  it('shelves with nothing on them are listed until each says what is on it', () => {
    const l = store([v('a', 3, ['produce']), v('b', 6), v('c', 9)]);
    expect(get(l, 'stocked')).toMatchObject({ done: false, text: '2 shelves or area still empty. Open Sections on the first one.' });
    expect(get(l, 'stocked').show?.places).toEqual(['b', 'c']);
    expect(get(store([v('a', 3, ['produce']), v('b', 6, ['snacks'])]), 'stocked').done).toBe(true);
  });
});
