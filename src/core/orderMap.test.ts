import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { modelKey, regenerate } from './generate';
import { Floor } from './floor';
import { locateProduct } from './locate';
import { applyTrips } from './orderMap';
import { planRoute } from './route';
import { answerModel, storeFromTemplate, storeModel } from './templates';
import type { Trip } from './trips';
import type { Point, Product, StoreLayout } from './types';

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

function names(map: StoreLayout, catalog: Catalog, products: Product[], from: Point = map.entrance) {
  const floor = new Floor(map);
  const stops = products.map((p) => {
    const loc = locateProduct(p, map, catalog);
    if (loc.kind !== 'spot') throw new Error(`${p.name} is ${loc.kind}`);
    return { name: p.name, point: loc.spot.point };
  });
  return planRoute(from, stops, map.checkout, floor.distance).map((s) => s.name);
}

const shelf = (map: StoreLayout, label: string) => map.places.find((p) => p.id === `g-shelf-${label}-L`);

describe('check-off order', () => {
  const shop = [
    item('apples', 'Apples', 'produce_fruits'),
    item('cereal', 'Cereal', 'breakfast_cereal'),
    item('pasta', 'Pasta', 'pasta_dry'),
    item('milk', 'Milk', 'dairy_eggs'),
    item('peas', 'Peas', 'frozen'),
  ];

  it('lays the first trip around the walls and one aisle, and walks it in that order', () => {
    const { map, catalog } = drawn(shop, [['Apples', 'Cereal', 'Pasta', 'Milk', 'Peas']]);
    const produce = map.places.find((p) => p.id === 'g-dept-produce');
    const dairy = map.places.find((p) => p.id === 'g-dept-dairy');
    const frozen = map.places.find((p) => p.id === 'g-dept-frozen');
    expect(produce?.kind).toBe('shelf');
    expect(dairy?.kind).toBe('shelf');
    expect(frozen?.kind).toBe('shelf');
    if (produce?.kind === 'shelf') expect(produce.orientation === 'vertical' && produce.x > map.width / 2).toBe(true);
    if (dairy?.kind === 'shelf') expect(dairy.orientation).toBe('horizontal');
    if (frozen?.kind === 'shelf') expect(frozen.orientation === 'vertical' && frozen.x < map.width / 2).toBe(true);
    const cats = shelf(map, '1')?.categories ?? [];
    expect(cats).toEqual(expect.arrayContaining(['breakfast_cereal', 'pasta_dry']));
    expect(cats.indexOf('pasta_dry')).toBeLessThan(cats.indexOf('breakfast_cereal'));
    expect(shelf(map, '2')?.categories ?? []).toEqual([]);
    // The door is mid-front, so the front of aisle 1 is the nearest stop. The rest of the walk follows.
    expect(names(map, catalog, shop)).toEqual(['Cereal', 'Apples', 'Pasta', 'Milk', 'Peas']);
  });

  it('keeps water and soda one section when nothing is checked between them', () => {
    const products = [item('w', 'Water', 'beverages_water'), item('s', 'Soda', 'beverages_soda')];
    const { map } = drawn(products, [['Water', 'Soda']]);
    const left = map.places.filter((p) => p.id.endsWith('-L') && (p.categories.includes('beverages_water') || p.categories.includes('beverages_soda')));
    expect(left).toHaveLength(1);
    expect(left[0].categories).toEqual(expect.arrayContaining(['beverages_water', 'beverages_soda', 'beverages']));
  });

  it('splits water and soda when something is checked between them', () => {
    const products = [item('w', 'Water', 'beverages_water'), item('c', 'Chips', 'snacks_chips'), item('s', 'Soda', 'beverages_soda')];
    const { map, catalog } = drawn(products, [['Water', 'Chips', 'Soda']]);
    const left = shelf(map, '1');
    expect(left?.categories).toEqual(['beverages_soda', 'snacks_chips', 'beverages_water']);
    expect(left?.categories).not.toContain('beverages');
    expect(names(map, catalog, products)).toEqual(['Water', 'Chips', 'Soda']);
  });

  it('splits noodles, rice and quinoa when other things sit between them, and merges them when they do not', () => {
    const apart = [
      item('n', 'Noodles', 'pasta_dry'), item('c', 'Cereal', 'breakfast_cereal'),
      item('r', 'Rice', 'grains_rice'), item('k', 'Chips', 'snacks_chips'), item('q', 'Quinoa', 'grains_other'),
    ];
    const split = drawn(apart, [['Noodles', 'Cereal', 'Rice', 'Chips', 'Quinoa']]);
    expect(shelf(split.map, '1')?.categories).toEqual(['grains_other', 'snacks_chips', 'grains_rice', 'breakfast_cereal', 'pasta_dry']);
    const together = [item('n', 'Noodles', 'pasta_dry'), item('r', 'Rice', 'grains_rice'), item('q', 'Quinoa', 'grains_other')];
    const one = drawn(together, [['Noodles', 'Rice', 'Quinoa']]);
    expect(shelf(one.map, '1')?.categories).toEqual(expect.arrayContaining(['pasta_dry', 'grains_rice', 'grains_other', 'pasta_rice_grains']));
    expect(mapPlaces(one.map)).toBe(1);
  });

  it('sorts an item with no category between the things it was checked between', () => {
    const products = [item('c', 'Cereal', 'breakfast_cereal'), item('loose', 'Loose'), item('p', 'Pasta', 'pasta_dry')];
    const { map, catalog } = drawn(products, [['Cereal', 'Loose', 'Pasta']]);
    expect(names(map, catalog, products)).toEqual(['Cereal', 'Loose', 'Pasta']);
    const loc = locateProduct(products[1], map, catalog);
    expect(loc.kind).toBe('spot');
    if (loc.kind === 'spot') expect(loc.exact).toBe(false);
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
    expect(shelf(branched.map, '1')?.categories).toEqual(expect.arrayContaining(['breakfast_cereal', 'pasta_rice_grains', 'canned_jarred']));
    expect(shelf(branched.map, '1')?.categories).not.toContain('snacks');
    expect(shelf(branched.map, '2')?.categories).toContain('snacks');

    const swap = [
      item('c', 'Cereal', 'breakfast_cereal'), item('s', 'Snacks', 'snacks'),
      item('j', 'Soup', 'canned_jarred'), item('b', 'Flour', 'baking'),
    ];
    const swapped = drawn(swap, [['Cereal', 'Snacks', 'Soup', 'Flour'], ['Cereal', 'Snacks', 'Flour', 'Soup']]);
    expect(shelf(swapped.map, '1')?.categories).toEqual(expect.arrayContaining(['breakfast_cereal', 'snacks', 'canned_jarred', 'baking']));
    expect(shelf(swapped.map, '2')?.categories ?? []).toEqual([]);
  });

  it('does not reverse an order two trips agreed on, and drops a section nothing still picks', () => {
    const products = [item('c', 'Cereal', 'breakfast_cereal'), item('p', 'Pasta', 'pasta_rice_grains')];
    const kept = drawn(products, [['Cereal', 'Pasta'], ['Cereal', 'Pasta'], ['Pasta', 'Cereal']]);
    const cats = shelf(kept.map, '1')?.categories ?? [];
    expect(cats.indexOf('pasta_rice_grains')).toBeLessThan(cats.indexOf('breakfast_cereal'));
    const gone = drawn(products, [['Cereal']]);
    expect(gone.map.places.some((p) => p.categories.includes('pasta_rice_grains'))).toBe(false);
    expect(shelf(gone.map, '1')?.categories).toContain('breakfast_cereal');
  });

  it('from the cereal, the next stop is the pasta, not the frozen food', () => {
    const { map, catalog } = drawn(shop, [['Apples', 'Cereal', 'Pasta', 'Milk', 'Peas']]);
    const here = locateProduct(shop[1], map, catalog);
    if (here.kind !== 'spot') throw new Error(here.kind);
    const rest = shop.filter((p) => p.name === 'Pasta' || p.name === 'Milk' || p.name === 'Peas');
    expect(names(map, catalog, rest, here.spot.point)[0]).toBe('Pasta');
  });

  it('leaves a clued category where the shopper put it', () => {
    const products = [
      item('c', 'Cereal', 'breakfast_cereal', { clues: { s: { kind: 'aisle', aisle: '4', pos: 'middle' } } }),
      item('s', 'Snacks', 'snacks'),
    ];
    const { map } = drawn(products, [['Cereal', 'Snacks']]);
    expect(map.places.some((p) => p.categories.includes('breakfast_cereal') && /g-shelf-4-/.test(p.id))).toBe(true);
    expect(map.places.some((p) => p.categories.includes('breakfast_cereal') && /g-shelf-1-/.test(p.id))).toBe(false);
    expect(shelf(map, '1')?.categories).toContain('snacks');
  });

  it('a saved spot wins over the derived one', () => {
    const products = [item('a', 'Apples', 'produce_fruits'), item('loose', 'Loose'), item('c', 'Cereal', 'breakfast_cereal')];
    const { map, catalog } = drawn(products, [['Apples', 'Loose', 'Cereal']]);
    const learned = locateProduct(products[1], map, catalog);
    expect(learned.kind).toBe('spot');
    const saved = { ...products[1], locations: { s: 'g-dept-produce@0.2,0.5' } };
    const loc = locateProduct(saved, map, catalog);
    expect(loc.kind).toBe('spot');
    if (loc.kind === 'spot') {
      expect(loc.exact).toBe(true);
      expect(loc.spot.placeId).toBe('g-dept-produce');
    }
  });

  it('follows the trip on a blank template store, ahead of the template’s usual walls', () => {
    const layout = storeFromTemplate('A', 'conventional', undefined, { blank: true });
    const products = [item('m', 'Milk', 'dairy_eggs'), item('c', 'Cereal', 'breakfast_cereal'), item('a', 'Apples', 'produce_fruits')];
    const catalog = new Catalog(products, []);
    const trips = [{ layoutId: layout.id, start: 0, picks: products.map((p, n) => ({ productId: p.id, name: p.name, at: n })) }];
    const map = regenerate(layout, storeModel(layout, products, trips, catalog));
    const dairy = map.places.find((p) => p.id === 'g-dept-dairy');
    const produce = map.places.find((p) => p.id === 'g-dept-produce');
    expect(dairy?.kind).toBe('shelf');
    expect(produce?.kind).toBe('shelf');
    if (dairy?.kind === 'shelf') expect(dairy.orientation === 'vertical' && dairy.x > map.width / 2).toBe(true);
    if (produce?.kind === 'shelf') expect(produce.orientation).toBe('horizontal');
    expect(map.places.some((p) => p.categories.includes('breakfast_cereal'))).toBe(true);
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
