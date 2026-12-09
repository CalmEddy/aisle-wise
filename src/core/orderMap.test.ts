import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { modelKey, regenerate } from './generate';
import { locateProduct } from './locate';
import { applyTrips } from './orderMap';
import { answerModel, storeFromTemplate, storeModel } from './templates';
import type { Trip } from './trips';
import type { Product, StoreLayout } from './types';

const blank = (): StoreLayout => ({
  id: 's', name: 'S', width: 30, height: 24, places: [],
  entrance: { x: 15, y: 23 }, checkout: { x: 8, y: 22 },
  gen: { enabled: true, entrance: 'left', locked: [], blank: true, aisleCount: 8 },
});

const item = (id: string, name: string, categoryId?: string, extra: Partial<Product> = {}): Product =>
  ({ id, name, ...(categoryId && { categoryId }), ...extra });

function tripsOf(products: Product[], walks: string[][]): Trip[] {
  return walks.map((walk, t) => ({
    layoutId: 's',
    start: t * 1e12,
    picks: walk.map((name, n) => {
      const p = products.find((x) => x.name === name)!;
      return { productId: p.id, name, at: t * 1e12 + n };
    }),
  }));
}

function drawn(products: Product[], walks: string[][]) {
  const catalog = new Catalog(products, []);
  const base = blank();
  const tripList = tripsOf(products, walks);
  const learned = applyTrips(answerModel(base, products), base, products, tripList, catalog);
  const model = storeModel(base, products, tripList, catalog);
  const map = regenerate({ ...base, gen: { ...base.gen!, itemAt: learned.itemAt } }, model);
  return { catalog, model, map };
}

const shelf = (map: StoreLayout, id: string) => map.places.find((p) => p.id === id);
const cats = (map: StoreLayout, id: string) => shelf(map, id)?.categories ?? [];
const onAisle = (map: StoreLayout, cat: string) => map.places.some((p) => /^g-shelf-\d+-[LR]$/.test(p.id) && p.categories.includes(cat));

function asShelf(map: StoreLayout, id: string) {
  const p = shelf(map, id);
  if (!p || p.kind !== 'shelf') throw new Error(id);
  return p;
}

describe('check-off order', () => {
  const shop = [
    item('apples', 'Apples', 'produce_fruits'),
    item('cereal', 'Cereal', 'breakfast_cereal'),
    item('pasta', 'Pasta', 'pasta_dry'),
    item('milk', 'Milk', 'dairy_eggs'),
    item('peas', 'Peas', 'frozen'),
  ];

  it('puts produce on the entrance wall, dairy on the back, and frozen on the side', () => {
    const { map } = drawn(shop, [['Apples', 'Cereal', 'Pasta', 'Milk', 'Peas']]);
    const produce = asShelf(map, 'g-dept-produce');
    const dairy = asShelf(map, 'g-dept-dairy');
    const frozen = asShelf(map, 'g-dept-frozen');
    expect(produce.categories).toContain('produce');
    expect(produce.orientation).toBe('vertical');
    expect(onAisle(map, 'produce')).toBe(false);
    expect(cats(map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(map, 'g-shelf-2-L')).toContain('pasta_dry');
    expect(dairy.categories).toEqual(expect.arrayContaining(['dairy_eggs', 'cheese']));
    expect(dairy.orientation).toBe('horizontal');
    expect(dairy.guess).toBeFalsy();
    expect(onAisle(map, 'dairy_eggs')).toBe(false);
    expect(frozen.categories).toContain('frozen');
    expect(frozen.orientation).toBe('vertical');
    expect(frozen.x).toBeLessThan(asShelf(map, 'g-shelf-1-L').x);
    expect(onAisle(map, 'frozen')).toBe(false);
    for (const n of [3, 4, 5, 6, 7, 8]) expect(cats(map, `g-shelf-${n}-L`)).toEqual([]);
    expect(shelf(map, 'g-shelf-1-L')?.guess).toBeFalsy();
    expect(shelf(map, 'g-shelf-5-L')?.guess).toBe(true);
  });

  it('keeps water and soda one section when nothing is checked between them', () => {
    const products = [item('w', 'Water', 'beverages_water'), item('s', 'Soda', 'beverages_soda')];
    const { map } = drawn(products, [['Water', 'Soda']]);
    const left = map.places.filter((p) => p.id.endsWith('-L') && (p.categories.includes('beverages_water') || p.categories.includes('beverages_soda')));
    expect(left).toHaveLength(1);
    expect(left[0].categories).toEqual(expect.arrayContaining(['beverages_water', 'beverages_soda', 'beverages']));
  });

  it('splits water and soda onto three faces when something is checked between them', () => {
    const products = [item('w', 'Water', 'beverages_water'), item('c', 'Chips', 'snacks_chips'), item('s', 'Soda', 'beverages_soda')];
    const { map } = drawn(products, [['Water', 'Chips', 'Soda']]);
    expect(cats(map, 'g-shelf-1-L')).toEqual(expect.arrayContaining(['beverages_water']));
    expect(cats(map, 'g-shelf-2-L')).toEqual(expect.arrayContaining(['snacks_chips']));
    expect(cats(map, 'g-shelf-3-L')).toEqual(expect.arrayContaining(['beverages_soda']));
    expect(cats(map, 'g-shelf-1-L')).not.toContain('beverages');
    expect(cats(map, 'g-shelf-4-L')).toEqual([]);
  });

  it('splits noodles, rice and quinoa when other things sit between them, and merges them when they do not', () => {
    const apart = [
      item('n', 'Noodles', 'pasta_dry'), item('c', 'Cereal', 'breakfast_cereal'),
      item('r', 'Rice', 'grains_rice'), item('k', 'Chips', 'snacks_chips'), item('q', 'Quinoa', 'grains_other'),
    ];
    const split = drawn(apart, [['Noodles', 'Cereal', 'Rice', 'Chips', 'Quinoa']]);
    expect(cats(split.map, 'g-shelf-1-L')).toContain('pasta_dry');
    expect(cats(split.map, 'g-shelf-2-L')).toContain('breakfast_cereal');
    expect(cats(split.map, 'g-shelf-3-L')).toContain('grains_rice');
    expect(cats(split.map, 'g-shelf-4-L')).toContain('snacks_chips');
    expect(cats(split.map, 'g-shelf-5-L')).toContain('grains_other');
    const together = [item('n', 'Noodles', 'pasta_dry'), item('r', 'Rice', 'grains_rice'), item('q', 'Quinoa', 'grains_other')];
    const one = drawn(together, [['Noodles', 'Rice', 'Quinoa']]);
    expect(cats(one.map, 'g-shelf-1-L')).toEqual(expect.arrayContaining(['pasta_dry', 'grains_rice', 'grains_other', 'pasta_rice_grains']));
    expect(mapPlaces(one.map)).toBe(1);
  });

  it('sorts an item with no category between the things it was checked between', () => {
    const products = [item('c', 'Cereal', 'breakfast_cereal'), item('loose', 'Loose'), item('p', 'Pasta', 'pasta_dry')];
    const { map, catalog } = drawn(products, [['Cereal', 'Loose', 'Pasta']]);
    expect(cats(map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(map, 'g-shelf-2-L')).toContain('pasta_dry');
    const loc = locateProduct(products[1], map, catalog);
    expect(loc.kind).toBe('spot');
    if (loc.kind === 'spot') {
      expect(loc.exact).toBe(false);
      expect(loc.spot.placeId).toBe('g-shelf-2-R');
      expect(asShelf(map, 'g-shelf-2-R').x).toBeLessThan(asShelf(map, 'g-shelf-1-L').x);
      expect(asShelf(map, 'g-shelf-2-R').x).toBeGreaterThan(asShelf(map, 'g-shelf-2-L').x);
    }
    expect(products[1].locations).toBeUndefined();
  });

  it('adds an aisle for a real branch, and only reorders a swap', () => {
    const branch = [
      item('c', 'Cereal', 'breakfast_cereal'), item('p', 'Pasta', 'pasta_rice_grains'),
      item('j', 'Soup', 'canned_jarred'), item('s', 'Snacks', 'snacks'),
    ];
    const branched = drawn(branch, [
      ['Cereal', 'Pasta', 'Soup'], ['Cereal', 'Pasta', 'Soup'],
      ['Cereal', 'Pasta', 'Snacks'], ['Cereal', 'Pasta', 'Snacks'],
    ]);
    expect(cats(branched.map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(branched.map, 'g-shelf-2-L')).toContain('pasta_rice_grains');
    expect(cats(branched.map, 'g-shelf-3-L')).toContain('canned_jarred');
    expect(cats(branched.map, 'g-shelf-1-L')).not.toContain('snacks');
    expect(cats(branched.map, 'g-shelf-3-R')).toContain('snacks');

    const swap = [
      item('c', 'Cereal', 'breakfast_cereal'), item('s', 'Snacks', 'snacks'),
      item('j', 'Soup', 'canned_jarred'), item('b', 'Flour', 'baking'),
    ];
    const swapped = drawn(swap, [['Cereal', 'Snacks', 'Soup', 'Flour'], ['Cereal', 'Snacks', 'Flour', 'Soup']]);
    expect(cats(swapped.map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(swapped.map, 'g-shelf-2-L')).toContain('snacks');
    expect(cats(swapped.map, 'g-shelf-3-L')).toContain('canned_jarred');
    expect(cats(swapped.map, 'g-shelf-4-L')).toContain('baking');
    expect(cats(swapped.map, 'g-shelf-5-L')).toEqual([]);
  });

  it('does not reverse an order two trips agreed on, and drops a section nothing still picks', () => {
    const products = [item('c', 'Cereal', 'breakfast_cereal'), item('p', 'Pasta', 'pasta_rice_grains')];
    const kept = drawn(products, [['Cereal', 'Pasta'], ['Cereal', 'Pasta'], ['Pasta', 'Cereal']]);
    expect(cats(kept.map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(kept.map, 'g-shelf-2-L')).toContain('pasta_rice_grains');
    const gone = drawn(products, [['Cereal']]);
    expect(gone.map.places.some((p) => p.categories.includes('pasta_rice_grains'))).toBe(false);
    expect(cats(gone.map, 'g-shelf-1-L')).toContain('breakfast_cereal');
  });

  it('leaves a clued category where the shopper put it', () => {
    const products = [
      item('c', 'Cereal', 'breakfast_cereal', { clues: { s: { kind: 'aisle', aisle: '4', pos: 'middle' } } }),
      item('s', 'Snacks', 'snacks'),
    ];
    const { map } = drawn(products, [['Cereal', 'Snacks']]);
    expect(map.places.some((p) => p.categories.includes('breakfast_cereal') && /g-shelf-4-/.test(p.id))).toBe(true);
    expect(map.places.some((p) => p.categories.includes('breakfast_cereal') && /g-shelf-1-/.test(p.id))).toBe(false);
    expect(cats(map, 'g-shelf-1-L')).toContain('snacks');
  });

  it('a saved spot wins over the derived one', () => {
    const products = [item('a', 'Apples', 'produce_fruits'), item('loose', 'Loose'), item('c', 'Cereal', 'breakfast_cereal')];
    const { map, catalog } = drawn(products, [['Apples', 'Loose', 'Cereal']]);
    const learned = locateProduct(products[1], map, catalog);
    expect(learned.kind).toBe('spot');
    const saved = { ...products[1], locations: { s: 'g-shelf-1-L@0.2,0.5' } };
    const loc = locateProduct(saved, map, catalog);
    expect(loc.kind).toBe('spot');
    if (loc.kind === 'spot') {
      expect(loc.exact).toBe(true);
      expect(loc.spot.placeId).toBe('g-shelf-1-L');
    }
  });

  it('follows the trip on a blank template store, ahead of the template’s usual walls', () => {
    const layout = storeFromTemplate('A', 'conventional', undefined, { blank: true });
    const products = [item('m', 'Milk', 'dairy_eggs'), item('c', 'Cereal', 'breakfast_cereal'), item('a', 'Apples', 'produce_fruits')];
    const catalog = new Catalog(products, []);
    const trips = [{ layoutId: layout.id, start: 0, picks: products.map((p, n) => ({ productId: p.id, name: p.name, at: n })) }];
    const map = regenerate(layout, storeModel(layout, products, trips, catalog));
    const dairy = asShelf(map, 'g-dept-dairy');
    expect(dairy.orientation).toBe('horizontal');
    expect(dairy.categories).toEqual(expect.arrayContaining(['dairy_eggs', 'cheese']));
    expect(onAisle(map, 'dairy_eggs')).toBe(false);
    expect(cats(map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(map, 'g-shelf-2-L')).toContain('produce');
    expect(map.places.some((p) => p.id === 'g-dept-produce')).toBe(false);
  });

  it('keeps a leading bakery on the entrance wall when one trip sandwiches it between aisles', () => {
    const products = [
      item('bananas', 'Bananas', 'produce_fruits'), item('bread', 'Bread', 'bakery_bread'), item('milk', 'Milk', 'dairy_eggs'),
      item('oranges', 'Oranges', 'produce_fruits'), item('crackers', 'Crackers', 'snacks_crackers'),
      item('rolls', 'Rolls', 'bakery_buns_rolls'), item('cereal', 'Cereal', 'breakfast_cereal'), item('pizza', 'Pizza', 'frozen_pizza_appetizers'),
    ];
    const { map } = drawn(products, [
      ['Bananas', 'Bread', 'Milk'],
      ['Oranges', 'Crackers', 'Rolls', 'Cereal', 'Pizza'],
    ]);
    const produce = asShelf(map, 'g-dept-produce');
    const bakery = asShelf(map, 'g-dept-bakery');
    const dairy = asShelf(map, 'g-dept-dairy');
    const frozen = asShelf(map, 'g-dept-frozen');
    expect(produce.categories).toContain('produce');
    expect(map.places.filter((p) => p.categories.includes('produce'))).toHaveLength(1);
    expect(produce.y).toBeGreaterThan(bakery.y);
    expect(bakery.categories).toContain('bakery_bread');
    expect(onAisle(map, 'bakery_bread')).toBe(false);
    expect(dairy.orientation).toBe('horizontal');
    expect(dairy.guess).toBe(true);
    expect(onAisle(map, 'dairy_eggs')).toBe(false);
    expect(cats(map, 'g-shelf-1-L')).toContain('snacks_crackers');
    expect(cats(map, 'g-shelf-2-L')).toContain('breakfast_cereal');
    expect(frozen.orientation).toBe('vertical');
    expect(onAisle(map, 'frozen')).toBe(false);
    for (const n of [3, 4, 5, 6, 7, 8]) expect(cats(map, `g-shelf-${n}-L`)).toEqual([]);

    const again = drawn(products, [
      ['Bananas', 'Bread', 'Milk'],
      ['Oranges', 'Crackers', 'Rolls', 'Cereal', 'Pizza'],
      ['Cereal', 'Milk'],
    ]);
    expect(asShelf(again.map, 'g-dept-dairy').guess).toBeFalsy();
    expect(asShelf(again.map, 'g-dept-dairy').orientation).toBe('horizontal');
    expect(cats(again.map, 'g-shelf-2-L')).toContain('breakfast_cereal');
    expect(onAisle(again.map, 'dairy_eggs')).toBe(false);
  });

  it('keeps a section walked the same way twice, and lets one contrary walk move a section that was only seen once', () => {
    const products = [
      item('bananas', 'Bananas', 'produce_fruits'), item('bread', 'Bread', 'bakery_bread'), item('milk', 'Milk', 'dairy_eggs'),
    ];
    const settled = drawn(products, [
      ['Bananas', 'Bread', 'Milk'], ['Bananas', 'Bread', 'Milk'], ['Milk', 'Bread', 'Bananas'],
    ]);
    const produce = asShelf(settled.map, 'g-dept-produce');
    const bakery = asShelf(settled.map, 'g-dept-bakery');
    expect(produce.categories).toContain('produce');
    expect(bakery.categories).toContain('bakery_bread');
    expect(produce.y).toBeGreaterThan(bakery.y);
    expect(asShelf(settled.map, 'g-dept-dairy').orientation).toBe('horizontal');
    expect(onAisle(settled.map, 'produce')).toBe(false);
    expect(onAisle(settled.map, 'bakery_bread')).toBe(false);
    expect(onAisle(settled.map, 'dairy_eggs')).toBe(false);

    const once = [
      item('c', 'Cereal', 'breakfast_cereal'), item('p', 'Pasta', 'pasta_dry'),
    ];
    const moved = drawn(once, [['Cereal', 'Pasta'], ['Pasta', 'Cereal'], ['Pasta', 'Cereal']]);
    expect(cats(moved.map, 'g-shelf-1-L')).toContain('pasta_dry');
    expect(cats(moved.map, 'g-shelf-2-L')).toContain('breakfast_cereal');
  });

  it('parks a lone cheese on the back wall, and confirms the run when yogurt and lunch meat follow', () => {
    const baking = [
      item('sugar', 'Sugar', 'baking_flour_sugar'), item('flour', 'Flour', 'baking_flour_sugar'), item('icing', 'Icing', 'baking_flour_sugar'),
      item('cheese', 'Cheese', 'cheese_shredded'),
    ];
    const once = drawn(baking, [['Sugar', 'Flour', 'Icing', 'Cheese']]);
    const bakingShelf = once.map.places.filter((p) => /^g-shelf-\d+-L$/.test(p.id) && p.categories.includes('baking_flour_sugar'));
    expect(bakingShelf).toHaveLength(1);
    expect(cats(once.map, 'g-shelf-1-L')).toContain('baking_flour_sugar');
    const cheese = asShelf(once.map, 'g-dept-dairy');
    expect(cheese.orientation).toBe('horizontal');
    expect(cheese.guess).toBe(true);
    expect(cheese.categories).toEqual(expect.arrayContaining(['dairy_eggs', 'cheese']));
    expect(onAisle(once.map, 'cheese')).toBe(false);
    expect(onAisle(once.map, 'dairy_eggs')).toBe(false);

    const backed = drawn([
      ...baking,
      item('yogurt', 'Yogurt', 'dairy_yogurt'), item('lunch', 'Lunch meat', 'deli_meats'),
    ], [['Sugar', 'Cheese', 'Yogurt', 'Lunch meat']]);
    const dairy = asShelf(backed.map, 'g-dept-dairy');
    const deli = asShelf(backed.map, 'g-dept-deli');
    expect(dairy.guess).toBeFalsy();
    expect(deli.guess).toBeFalsy();
    expect(dairy.orientation).toBe('horizontal');
    expect(deli.orientation).toBe('horizontal');
    expect(dairy.x).toBeGreaterThan(deli.x);
    expect(deli.categories).toContain('deli');
    expect(onAisle(backed.map, 'deli')).toBe(false);
    expect(cats(backed.map, 'g-shelf-1-L')).toContain('baking_flour_sugar');
    expect(cats(backed.map, 'g-shelf-2-L')).toEqual([]);

    const trips = drawn(baking, [['Sugar', 'Cheese'], ['Flour', 'Cheese']]);
    expect(asShelf(trips.map, 'g-dept-dairy').guess).toBeFalsy();
  });

  it('starts the next aisle after a back-wall turn, and keeps frozen in a refrigerated run', () => {
    const turn = [
      item('cereal', 'Cereal', 'breakfast_cereal'), item('cheese', 'Cheese', 'cheese_shredded'),
      item('yogurt', 'Yogurt', 'dairy_yogurt'), item('soup', 'Soup', 'canned_jarred'),
    ];
    const { map } = drawn(turn, [['Cereal', 'Cheese', 'Yogurt', 'Soup']]);
    expect(cats(map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(map, 'g-shelf-2-L')).toContain('canned_jarred');
    expect(cats(map, 'g-shelf-1-R')).not.toContain('canned_jarred');
    expect(asShelf(map, 'g-dept-dairy').orientation).toBe('horizontal');
    expect(asShelf(map, 'g-dept-dairy').guess).toBeFalsy();
    expect(onAisle(map, 'dairy_eggs')).toBe(false);

    const side = [
      item('cereal', 'Cereal', 'breakfast_cereal'), item('pasta', 'Pasta', 'pasta_dry'), item('peas', 'Peas', 'frozen'),
    ];
    const ended = drawn(side, [['Cereal', 'Pasta', 'Peas']]);
    const freezer = asShelf(ended.map, 'g-dept-frozen');
    expect(freezer.orientation).toBe('vertical');
    expect(freezer.x).toBeLessThan(asShelf(ended.map, 'g-shelf-1-L').x);
    expect(onAisle(ended.map, 'frozen')).toBe(false);
    expect(cats(ended.map, 'g-shelf-1-L')).toContain('breakfast_cereal');
    expect(cats(ended.map, 'g-shelf-2-L')).toContain('pasta_dry');

    const inside = [
      item('cereal', 'Cereal', 'breakfast_cereal'), item('cheese', 'Cheese', 'cheese_shredded'),
      item('peas', 'Peas', 'frozen'), item('lunch', 'Lunch meat', 'deli_meats'),
    ];
    const run = drawn(inside, [['Cereal', 'Cheese', 'Peas', 'Lunch meat']]);
    const dairy = asShelf(run.map, 'g-dept-dairy');
    const frozen = asShelf(run.map, 'g-dept-frozen');
    const deli = asShelf(run.map, 'g-dept-deli');
    expect(frozen.orientation).toBe('horizontal');
    expect(dairy.x).toBeGreaterThan(frozen.x);
    expect(frozen.x).toBeGreaterThan(deli.x);
    expect(onAisle(run.map, 'frozen')).toBe(false);
  });

  it('adds nothing when there are no check-offs', () => {
    const base = blank();
    const catalog = new Catalog([], []);
    const settings = { entrance: 'left' as const };
    expect(modelKey(storeModel(base, []), settings)).toBe(modelKey(storeModel(base, [], [], catalog), settings));
  });
});

function mapPlaces(map: StoreLayout) {
  return map.places.filter((p) => /^g-shelf-\d+-L$/.test(p.id) && p.categories.length).length;
}
