import { describe, expect, it } from 'vitest';
import { locationTrust } from './trust';
import type { Location } from './locate';
import type { Spot, StoreLayout } from './types';

const spot = (placeId: string): Spot => ({ key: `${placeId}:dairy`, placeId, placeLabel: placeId, label: placeId, point: { x: 0, y: 0 }, mark: { x: 0, y: 0 } });
const layout = { places: [{ id: 'real' }, { id: 'assumed', guess: true }] } as unknown as StoreLayout;
const product = { id: 'p', name: 'Milk' };

describe('locationTrust', () => {
  it('a saved or answered spot is told', () => {
    const t = locationTrust({ kind: 'spot', spot: spot('real'), product, exact: true }, layout);
    expect(t).toEqual({ status: 'told', approx: false });
  });
  it('a spot worked out from neighbours or the category is inferred, and can be confirmed', () => {
    const t = locationTrust({ kind: 'spot', spot: spot('real'), product, exact: false }, layout);
    expect(t).toEqual({ status: 'inferred', approx: true, confirmKey: 'real:dairy' });
  });
  it('a told item on a shelf the map only assumes stays told but is drawn approximately', () => {
    const t = locationTrust({ kind: 'spot', spot: spot('assumed'), product, exact: true }, layout);
    expect(t).toEqual({ status: 'told', approx: true });
  });
  it('a clue the map cannot place is told', () => {
    const loc = { kind: 'clue', clue: { kind: 'dept', dept: 'produce' }, product } as unknown as Location;
    expect(locationTrust(loc, layout)).toEqual({ status: 'told', approx: false });
  });
  it('nothing known, and not sold', () => {
    expect(locationTrust({ kind: 'unknown' }, layout).status).toBe('unknown');
    expect(locationTrust({ kind: 'guess', categoryId: 'x', product }, layout).status).toBe('unknown');
    expect(locationTrust({ kind: 'not-sold', product }, layout).status).toBe('not-sold');
  });
});
