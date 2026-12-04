import { describe, expect, it } from 'vitest';
import { exactKey } from './geometry';
import { parentOf } from './taxonomy';
import { homeItems, settleShelves } from './shelf';
import { groupMiddle, groupStack, sectionAt } from './sections';
import type { Place, Product, StoreLayout } from './types';

const shelf = (categories: string[], extra: Partial<Place> = {}): Place =>
  ({ kind: 'shelf', id: 'a', label: 'Aisle', orientation: 'vertical', x: 2, y: 2, length: 12, categories, ...extra } as Place);
const store = (...places: Place[]): StoreLayout =>
  ({ id: 's', name: 'S', width: 30, height: 20, entrance: { x: 1, y: 19 }, checkout: { x: 5, y: 19 }, places });
const spot = (t: number, id = 'a') => exactKey(id, { u: t, v: 0.5 });
const item = (name: string, categoryId: string | undefined, key: string): Product => ({ id: name, name, categoryId, locations: { s: key } });
const settle = (l: StoreLayout, ps: Product[]) => settleShelves(l, ps, parentOf);
const uOf = (p: Product) => Number(/@([\d.]+),/.exec(p.locations!.s)![1]);

describe('settling a shelf', () => {
  it('leaves a settled shelf alone', () => {
    const l = store(shelf(['dairy_eggs', 'frozen']));
    const ps = [item('Milk', 'dairy_milk', spot(0.25)), item('Peas', 'frozen_vegetables', spot(0.75))];
    const r = settle(l, ps);
    expect(r.layout).toBe(l);
    expect(r.products).toBe(ps);
  });

  it('a section made by an item goes when its last item does, a pinned one stays', () => {
    const l = store(shelf(['frozen', 'personal_care'], { auto: ['personal_care'] }));
    const shampoo = item('Shampoo', 'personal_hair_care', spot(0.75));
    const toothpaste = item('Toothpaste', 'personal_oral_care', spot(0.75));
    const peas = item('Peas', 'frozen_vegetables', spot(0.25));
    expect(settle(l, [peas, shampoo, toothpaste]).layout).toBe(l);
    // Toothpaste leaves the shelf: Shampoo keeps the section.
    expect(settle(l, [peas, shampoo]).layout).toBe(l);
    // Shampoo leaves too: the section is gone, and Peas is where it was.
    const r = settle(l, [peas]);
    expect(r.layout.places[0].categories).toEqual(['frozen']);
    expect(r.layout.places[0].auto).toBeUndefined();
    // A section set by hand stays when empty.
    const pinned = store(shelf(['frozen', 'personal_care']));
    expect(settle(pinned, [peas]).layout).toBe(pinned);
  });

  it('milk moves out of Frozen Foods when a Dairy section is made, on the same shelf only', () => {
    const l = store(shelf(['frozen', 'dairy_eggs'], { auto: ['dairy_eggs'] }), shelf(['frozen'], { id: 'b', x: 6 }));
    const milk = item('Milk', 'dairy_milk', spot(0.25));
    const pizza = item('Pizza', 'frozen_pizza_appetizers', spot(0.25));
    const yogurt = item('Yogurt', 'dairy_yogurt', spot(0.75));
    const elsewhere = item('Milk 2', 'dairy_milk', spot(0.25, 'b'));
    const r = settle(l, [milk, pizza, yogurt, elsewhere]);
    const by = (n: string) => (r.products as Product[]).find((p) => p.name === n)!;
    expect(by('Milk').locations!.s).toBe(spot(0.75));
    expect(by('Pizza').locations!.s).toBe(spot(0.25));
    expect(by('Milk 2').locations!.s).toBe(spot(0.25, 'b'));
  });

  it('removing a section keeps its items: they go to the section for their kind, else the next one', () => {
    // Dairy was removed; milk was on it. Frozen is left.
    const l = store(shelf(['frozen', 'meat_seafood']));
    const milk = item('Milk', 'dairy_milk', spot(0.75));
    const r = settle(l, [milk]);
    expect(r.layout).toBe(l);
    expect(sectionAt(groupStack(['frozen', 'meat_seafood'], parentOf), 0.75)).toBe(1);
    // A section for its kind exists: it goes there.
    const l2 = store(shelf(['frozen', 'dairy_eggs']));
    const r2 = settle(l2, [item('Milk', 'dairy_milk', spot(0.25))]);
    expect((r2.products as Product[])[0].locations!.s).toBe(spot(0.75));
  });

  it('a shelf with no sections takes its items’ kinds as sections that last while they do', () => {
    const l = store(shelf([]));
    const r = settle(l, [item('Milk', 'dairy_milk', spot(0.5)), item('Yogurt', 'dairy_yogurt', spot(0.5)), item('Peas', 'frozen_vegetables', spot(0.9))]);
    expect(r.layout.places[0].categories).toEqual(['dairy_eggs', 'frozen']);
    expect(r.layout.places[0].auto).toEqual(['dairy_eggs', 'frozen']);
    const gs = groupStack(r.layout.places[0].categories, parentOf, r.layout.places[0].auto);
    const peas = (r.products as Product[]).find((p) => p.name === 'Peas')!;
    expect(sectionAt(gs, uOf(peas))).toBe(1);
    expect(groupMiddle(gs, 1)).toBeGreaterThan(0.5);
  });

  it('items with no kind on a shelf with no sections stay put (listed under "No category")', () => {
    const l = store(shelf([]));
    const ps = [item('Gadget', undefined, spot(0.5))];
    const r = settle(l, ps);
    expect(r.layout).toBe(l);
    expect(r.products).toBe(ps);
  });

  it('settles shelves the map built too: wine goes to Beer & Wine, and a wall with items takes their kinds', () => {
    const l = store(shelf(['beer_wine', 'dairy_eggs'], { id: 'g-shelf-6-R' }));
    const wine = item('Wine', 'alcohol_wine', spot(0.75, 'g-shelf-6-R'));
    const r = settle(l, [wine]);
    expect((r.products as Product[])[0].locations!.s).toBe(spot(0.25, 'g-shelf-6-R'));
    const wall = store(shelf([], { id: 'g-wall-x', label: 'Wall shelves' }));
    const w = settle(wall, [item('Apples', 'produce_fruits', spot(0.3, 'g-wall-x')), item('Bread', 'bakery_bread', spot(0.6, 'g-wall-x'))]);
    expect(w.layout.places[0].categories).toEqual(['produce', 'bakery_bread']);
  });

  it('leaves tables alone', () => {
    const table = store(shelf(['dairy_eggs'], { label: 'Table', auto: ['dairy_eggs'] }));
    expect(settle(table, []).layout).toBe(table);
  });

  it('is stable: settling twice changes nothing more', () => {
    const l = store(shelf(['frozen', 'dairy_eggs', 'personal_care'], { auto: ['dairy_eggs', 'personal_care'] }));
    const ps = [item('Milk', 'dairy_milk', spot(0.1)), item('Pizza', 'frozen_pizza_appetizers', spot(0.9)), item('Peas', 'frozen_vegetables', spot(0.1))];
    const once = settle(l, ps);
    const twice = settle(once.layout, once.products as Product[]);
    expect(twice.layout).toBe(once.layout);
    expect(twice.products).toBe(once.products);
  });
});

describe('items with no place go on the section for their kind', () => {
  const ids = new Set(['herbs', 'wine', 'soap']);
  const bare = (id: string, categoryId: string): Product => ({ id, name: id, categoryId });
  it('puts Fresh Herbs on Produce and Wine on Beer & Wine, once', () => {
    const l = store(shelf(['produce', 'beer_wine']));
    const r = homeItems(l, [bare('herbs', 'produce_fresh_herbs'), bare('wine', 'alcohol_wine'), bare('soap', 'household_cleaning')], ids, parentOf) as Product[];
    expect(r[0].locations!.s).toBe(spot(0.25));
    expect(r[1].locations!.s).toBe(spot(0.75));
    expect(r[2].locations).toBeUndefined();
    expect(r[0].homed).toEqual(['s']);
    // Taken off again: not put back.
    const { s: _, ...rest } = r[0].locations!;
    expect((homeItems(l, [{ ...r[0], locations: rest }], ids, parentOf) as Product[])[0].locations).toEqual({});
  });
  it('leaves items that are placed, answered, or not on a list; and unlocked generated shelves', () => {
    const l = store(shelf(['produce']));
    const placed = { ...bare('herbs', 'produce_fresh_herbs'), locations: { s: 'a' } };
    expect(homeItems(l, [placed], ids, parentOf)[0]).toBe(placed);
    const off = bare('other', 'produce_fresh_herbs');
    expect(homeItems(l, [off], ids, parentOf)[0]).toBe(off);
    const built = store(shelf(['produce'], { id: 'g-shelf-1-L' }));
    const h = bare('herbs', 'produce_fresh_herbs');
    expect(homeItems(built, [h], ids, parentOf)[0]).toBe(h);
  });
});
