import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { defaultCategories } from './categories';
import { kindHomes, MAX_HOMES, withSavedPlace } from './homes';
import type { Place, Product, StoreLayout } from './types';

const catalog = new Catalog([], defaultCategories);
const shelf = (id: string, x: number, y: number, categories: string[]): Place => ({ kind: 'shelf', id, label: id, orientation: 'vertical', x, y, length: 6, categories });
const store = (places: Place[]): StoreLayout => ({ id: 's', name: 'S', width: 30, height: 24, places, entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 } });

describe('where a kind of thing could be', () => {
  it('lists the places that stock it, with the section to save', () => {
    const l = store([shelf('a', 5, 4, ['snacks']), shelf('b', 9, 4, ['pasta_rice_grains', 'snacks']), shelf('c', 13, 4, ['produce'])]);
    const homes = kindHomes(l, catalog, ['snacks']);
    expect(homes.map((h) => h.place.id).sort()).toEqual(['a', 'b']);
    expect(homes.find((h) => h.place.id === 'b')!.key).toBe('b:snacks');
  });

  it('counts a place for a subcategory when it stocks the category, and uses the category as the section', () => {
    const sub = defaultCategories.find((c) => c.parent === 'snacks')!;
    const l = store([shelf('a', 5, 4, ['snacks'])]);
    const homes = kindHomes(l, catalog, [sub.id]);
    expect(homes).toHaveLength(1);
    expect(homes[0].key).toBe('a:snacks');
  });

  it('joins several categories (a department), once per place', () => {
    const l = store([shelf('d', 5, 4, ['dairy_eggs', 'cheese']), shelf('e', 9, 4, ['cheese'])]);
    expect(kindHomes(l, catalog, ['dairy_eggs', 'cheese']).map((h) => h.place.id).sort()).toEqual(['d', 'e']);
  });

  it('is empty when nothing stocks it, and keeps to a handful, numbered in reading order', () => {
    expect(kindHomes(store([shelf('a', 5, 4, ['produce'])]), catalog, ['snacks'])).toEqual([]);
    const many = store(Array.from({ length: 10 }, (_, i) => shelf(`s${i}`, 2 + i * 2, 20 - i, ['snacks'])));
    const homes = kindHomes(many, catalog, ['snacks']);
    expect(homes).toHaveLength(MAX_HOMES);
    const ys = homes.map((h) => h.place.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });
});

describe('saving a place', () => {
  const p: Product = { id: 'p', name: 'Milk', locations: { other: 'x' }, clearedAt: ['s', 't'], mapClues: { s: { kind: 'dept', dept: 'dairy' } } };
  it('saves the key, and undoes "unknown here" for that store only', () => {
    const next = withSavedPlace(p, 's', 'a:dairy_eggs');
    expect(next.locations).toEqual({ other: 'x', s: 'a:dairy_eggs' });
    expect(next.clearedAt).toEqual(['t']);
    expect(next.mapClues).toBeUndefined();
  });
  it('with no key goes back to Automatic, and drops an empty clearedAt', () => {
    const next = withSavedPlace({ ...p, locations: { s: 'a' }, clearedAt: ['s'], mapClues: undefined }, 's', undefined);
    expect(next.locations).toEqual({});
    expect(next.clearedAt).toBeUndefined();
  });
  it('leaves the original alone', () => {
    withSavedPlace(p, 's', 'z');
    expect(p.locations).toEqual({ other: 'x' });
  });
});
