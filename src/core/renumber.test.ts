import { describe, expect, it } from 'vitest';
import { renumberSelection, selectionOrder } from './renumber';
import type { Shelf, StoreLayout } from './types';

const shelf = (id: string, label: string, x: number, y: number, o: 'vertical' | 'horizontal' = 'horizontal'): Shelf => ({
  kind: 'shelf', id, label, orientation: o, x, y, length: 4, categories: [],
});

describe('renumberSelection', () => {
  it('names horizontal shelves top to bottom from B1', () => {
    const l: StoreLayout = {
      id: 't', name: 'T', width: 30, height: 24,
      places: [
        shelf('s1', 'X', 5, 3),
        shelf('s2', 'Y', 5, 5),
        shelf('s3', 'Z', 5, 7),
        shelf('s4', 'W', 5, 9),
      ],
      entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
      labels: { example: 'B12', roles: ['section', 'shelf'], pairing: 'single' },
    };
    const ids = ['s1', 's2', 's3', 's4'];
    expect(selectionOrder(l, ids).map((o) => o.id)).toEqual(['s1', 's2', 's3', 's4']);
    const next = renumberSelection(l, ids, 'B1');
    expect(next.places.map((p) => p.label)).toEqual(['B1', 'B2', 'B3', 'B4']);
  });

  it('flips order and renumbers aisles', () => {
    const l: StoreLayout = {
      id: 't', name: 'T', width: 30, height: 24, places: [],
      entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
      aisles: [
        { id: 'a1', label: 'Aisle 9', x: 2, y: 5, w: 2, h: 10 },
        { id: 'a2', label: 'Aisle 8', x: 6, y: 5, w: 2, h: 10 },
        { id: 'a3', label: 'Aisle 7', x: 10, y: 5, w: 2, h: 10 },
      ],
    };
    const next = renumberSelection(l, ['a1', 'a2', 'a3'], 'Aisle 1', { flip: true });
    expect(next.aisles!.map((a) => a.label)).toEqual(['Aisle 3', 'Aisle 2', 'Aisle 1']);
  });

  it('rewrites shelf side labels from the aisle chips, in either direction', () => {
    const side = (id: string, label: string, x: number): Shelf => ({
      kind: 'shelf', id, label, orientation: 'vertical', x, y: 2, length: 8, categories: [],
    });
    const l: StoreLayout = {
      id: 't', name: 'T', width: 30, height: 24,
      entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
      places: [
        side('l6', '6L', 3), side('r6', '6R', 6),
        side('l4', '4L', 8), side('r4', '4R', 11),
        side('frozen', 'Frozen', 14),
      ],
      aisles: [
        { id: 'a6', label: 'Aisle 6', x: 4, y: 2, w: 2, h: 8 },
        { id: 'a4', label: 'Aisle 4', x: 9, y: 2, w: 2, h: 8 },
      ],
    };
    const next = renumberSelection(l, ['a6', 'a4'], 'Aisle 1');
    expect(next.aisles!.map((a) => a.label)).toEqual(['Aisle 1', 'Aisle 2']);
    expect(next.places.map((p) => p.label)).toEqual(['1L', '1R', '2L', '2R', 'Frozen']);
    const back = renumberSelection(l, ['a6', 'a4'], 'Aisle 1', { flip: true });
    expect(back.aisles!.map((a) => a.label)).toEqual(['Aisle 2', 'Aisle 1']);
    expect(back.places.map((p) => p.label)).toEqual(['2L', '2R', '1L', '1R', 'Frozen']);
  });

  it('gives every shelf beside an aisle the new number and L or R, even from the shelf', () => {
    const l: StoreLayout = {
      id: 't', name: 'T', width: 30, height: 24,
      entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
      places: [
        shelf('left', 'Shelf 2', 3, 2, 'vertical'),
        shelf('right', 'Pasta', 6, 2, 'vertical'),
        shelf('wall', 'Frozen', 14, 2, 'vertical'),
      ],
      aisles: [{ id: 'a4', label: 'Aisle 4', x: 4, y: 2, w: 2, h: 8 }],
    };
    const next = renumberSelection(l, ['left'], 'Aisle 1');
    expect(next.aisles!.map((a) => a.label)).toEqual(['Aisle 1']);
    expect(next.places.map((p) => p.label)).toEqual(['1L', '1R', 'Frozen']);
  });
});
