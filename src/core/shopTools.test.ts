import { describe, expect, it } from 'vitest';
import { blankStore } from './build';
import { shopTarget, shopTools } from './shopTools';
import type { Place, StoreLayout } from './types';

const layout: StoreLayout = {
  ...blankStore('Test'),
  places: [
    { kind: 'shelf', id: 'left', label: 'Frozen', x: 4, y: 2, orientation: 'vertical', length: 8, categories: ['frozen'] },
    { kind: 'shelf', id: 'right', label: 'Dairy', x: 7, y: 2, orientation: 'vertical', length: 8, categories: ['dairy'] },
    { kind: 'area', id: 'prod', label: 'Produce', x: 12, y: 2, w: 4, h: 4, categories: ['produce'] },
  ] as Place[],
  aisles: [{ id: 'a1', label: 'Aisle 1', x: 5, y: 2, w: 2, h: 8 }],
};

describe('shop map long-press', () => {
  it('offers edit tools for the shelf or area under the finger', () => {
    const shelf = shopTarget(layout, { x: 4, y: 4 });
    expect(shelf).toEqual({ kind: 'place', placeId: 'left', cell: { x: 4, y: 4 } });
    expect(shopTools(layout, shelf)).toEqual(['sections', 'move', 'resize', 'turn', 'renumber', 'delete']);
    const area = shopTarget(layout, { x: 13, y: 3 });
    expect(area).toMatchObject({ kind: 'place', placeId: 'prod' });
    expect(shopTools(layout, area)).toEqual(['sections', 'move', 'renumber', 'delete']);
  });

  it('opens the nearer shelf of the aisle that was pressed, and can move that aisle', () => {
    const walk = shopTarget(layout, { x: 5, y: 4 });
    expect(walk).toEqual({ kind: 'aisle', aisleId: 'a1', placeId: 'left', cell: { x: 5, y: 4 } });
    expect(shopTools(layout, walk)).toEqual(['sections', 'move', 'resize', 'renumber', 'cut']);
    const far = shopTarget(layout, { x: 6, y: 4 });
    expect(far).toMatchObject({ kind: 'aisle', placeId: 'right' });
  });

  it('offers add tools on open floor', () => {
    const floor = shopTarget(layout, { x: 1, y: 1 });
    expect(floor).toEqual({ kind: 'floor', cell: { x: 1, y: 1 } });
    expect(shopTools(layout, floor)).toEqual(['shelf', 'area', 'brush', 'door', 'checkout']);
  });
});
