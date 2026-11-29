import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { buildModel, regenerate } from './generate';
import { locateProduct } from './locate';
import { locationTrust } from './trust';
import type { Product, StoreLayout } from './types';

/** What one answer may and may not claim about the store: told stays solid, the rest is drawn as a guess. */
const blank: StoreLayout = { id: 's', name: 'S', width: 30, height: 24, places: [], entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
  gen: { enabled: true, entrance: 'left', locked: [] } };
const apples: Product = { id: 'apples', name: 'Apples', categoryId: 'produce_fruits', clues: { s: { kind: 'dept', dept: 'produce' } } };
const bread: Product = { id: 'bread', name: 'Bread', categoryId: 'bakery_bread', clues: { s: { kind: 'aisle', aisle: '7', side: 'R' } } };

describe('assumed parts of a generated map', () => {
  it('"Produce" without a wall answer puts it on the usual wall, drawn as a guess', () => {
    const l = regenerate(blank, buildModel([apples], 's'));
    expect(l.places.find((p) => p.id === 'g-dept-produce')?.guess).toBe(true);
  });

  it('once the wall is answered (right or left), Produce is no longer a guess', () => {
    for (const produce of ['near', 'far'] as const) {
      const l = regenerate({ ...blank, gen: { ...blank.gen!, produce } }, buildModel([apples], 's'));
      expect(l.places.find((p) => p.id === 'g-dept-produce')?.guess).toBeUndefined();
    }
  });

  it('"Aisle 7" makes seven aisles, but only aisle 7 is said: the six before it are guesses', () => {
    const l = regenerate(blank, buildModel([bread], 's'));
    expect(l.aisles!.map((a) => `${a.label}${a.guess ? '?' : ''}`)).toEqual(
      ['Aisle 1?', 'Aisle 2?', 'Aisle 3?', 'Aisle 4?', 'Aisle 5?', 'Aisle 6?', 'Aisle 7'],
    );
    const shelves = l.places.filter((p) => p.id.startsWith('g-shelf-'));
    expect(shelves.filter((p) => p.guess).length).toBeGreaterThanOrEqual(6);
    expect(shelves.find((p) => p.id === 'g-shelf-7-R')?.guess).toBeUndefined();
  });
});

describe('how much to trust where an item shows', () => {
  it('an item answered is told; a same-kind item beside it is only inferred, and can be confirmed', () => {
    const l = regenerate(blank, buildModel([apples], 's'));
    const pear: Product = { id: 'pear', name: 'Pears', categoryId: 'produce_fruits' };
    const catalog = new Catalog([apples, pear], []);
    const told = locationTrust(locateProduct(apples, l, catalog), l);
    const inferred = locationTrust(locateProduct(pear, l, catalog), l);
    expect(told.status).toBe('told');
    expect(inferred.status).toBe('inferred');
    expect(inferred.confirmKey).toBeTruthy();
    // The produce wall itself is a guess, so even the told item is drawn approximately.
    expect(told.approx).toBe(true);
  });
});

describe('a new typical store has working aisles from the start', () => {
  it('everyday aisle goods (cereal, pasta, snacks, paper goods) land on an aisle, drawn as guesses', async () => {
    const { storeFromTemplate } = await import('./templates');
    const l = storeFromTemplate('K', 'conventional');
    const aisleShelves = l.places.filter((p) => p.id.startsWith('g-shelf-'));
    const stocked = (cat: string) => aisleShelves.filter((p) => p.categories.some((c) => c === cat || c.startsWith(cat)));
    for (const cat of ['breakfast_cereal', 'pasta_rice_grains', 'snacks', 'paper_goods']) {
      expect(stocked(cat).length, cat).toBeGreaterThan(0);
      expect(stocked(cat).every((p) => p.guess), `${cat} drawn as a guess`).toBe(true);
    }
  });
});
