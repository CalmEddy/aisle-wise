import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { regenerate } from './generate';
import { describeArrangement, learnArrangement } from './learn';
import { storeModel } from './templates';
import type { Trip } from './trips';
import type { Product, StoreLayout } from './types';

const products: Product[] = [
  { id: 'apples', name: 'Apples', categoryId: 'produce_fruits' },
  { id: 'cereal', name: 'Cereal', categoryId: 'breakfast_cereal' },
  { id: 'pasta', name: 'Pasta', categoryId: 'pasta_dry' },
];
const catalog = new Catalog(products, []);
const blank: StoreLayout = {
  id: 's', name: 'S', width: 30, height: 24, places: [], entrance: { x: 15, y: 23 }, checkout: { x: 8, y: 22 },
  gen: { enabled: true, entrance: 'left', locked: [], blank: true, aisleCount: 8 },
};
const trip = (names: string[], start = 0): Trip => ({
  layoutId: 's', start,
  picks: names.map((name, i) => ({ productId: products.find((p) => p.name === name)!.id, name, at: start + i })),
});

describe('the autobuild', () => {
  it('places sections from the trips and does not ask which way the store faces', () => {
    const learned = learnArrangement(blank, products, [trip(['Apples', 'Cereal', 'Pasta'])], catalog);
    expect(learned.apply).toEqual({});
    expect(learned.question).toBeUndefined();
    expect(learned.picks).toBe(3);
    expect(learned.notice).toBeTruthy();
    expect(learned.stamp).toBeTruthy();
  });

  it('says nothing once the map already shows those sections', () => {
    const trips = [trip(['Apples', 'Cereal', 'Pasta'])];
    const map = regenerate(blank, storeModel(blank, products, trips, catalog));
    const learned = learnArrangement(map, products, trips, catalog);
    expect(learned.apply).toEqual({});
    expect(learned.question).toBeUndefined();
    expect(learned.notice).toBeUndefined();
  });

  it('leaves a store with no generated map alone', () => {
    const plain: StoreLayout = { ...blank, gen: undefined };
    expect(learnArrangement(plain, products, [trip(['Apples'])], catalog)).toEqual({ apply: {}, picks: 0 });
  });

  it('describes a hand-set arrangement in plain words', () => {
    expect(describeArrangement({ aisleOne: 'far' })).toBe('aisle 1 is on the left');
    expect(describeArrangement({ produce: 'far' })).toBe('Produce is along the left wall');
  });
});
