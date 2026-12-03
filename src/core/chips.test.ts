import { describe, expect, it } from 'vitest';
import { defaultCategories } from './categories';
import { chipChoices, choiceForCategory, COMMON_CATEGORY_IDS, startChips, tempFor } from './chips';

const looks = new Map(defaultCategories.filter((c) => !c.parent).map((c) => [c.id, { color: c.color, icon: c.icon }]));

describe('chips for naming a part of the store', () => {
  const chips = chipChoices(defaultCategories, looks);
  const by = (key: string) => chips.find((c) => c.key === key)!;

  it('are the top-level categories, in store order, one chip each', () => {
    const tops = defaultCategories.filter((c) => !c.parent).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    expect(chips.map((c) => c.key)).toEqual(tops.map((c) => `cat:${c.id}`));
    expect(chips.slice(0, 6).map((c) => c.label)).toEqual(['Produce', 'Bakery & Bread', 'Deli & Prepared Foods', 'Meat & Seafood', 'Dairy & Eggs', 'Cheese']);
    expect(new Set(chips.map((c) => c.key)).size).toBe(chips.length);
  });

  it('cover every top-level category, and never a subcategory', () => {
    const tops = defaultCategories.filter((c) => !c.parent).map((c) => c.id);
    expect(chips.flatMap((c) => c.categories).sort()).toEqual([...tops].sort());
  });

  it('one tap says what it stocks, and whether it is cold', () => {
    expect(by('cat:produce')).toMatchObject({ label: 'Produce', categories: ['produce'] });
    expect(by('cat:produce').temp).toBeUndefined();
    expect(by('cat:frozen').temp).toBe('frozen');
    expect(by('cat:dairy_eggs')).toMatchObject({ categories: ['dairy_eggs'], temp: 'chilled' });
    expect(by('cat:cheese').temp).toBe('chilled');
    expect(by('cat:snacks')).toMatchObject({ label: 'Snacks & Candy', categories: ['snacks'] });
    expect(by('cat:snacks').temp).toBeUndefined();
  });

  it('give each chip its icon and colour', () => {
    expect(by('cat:produce').icon).toBe('🥬');
    expect(by('cat:produce').color).toBeTruthy();
    expect(by('cat:snacks').icon).toBe('🥨');
  });

  it('More…: any category, including subcategories, becomes a chip with its parent’s look', () => {
    const sub = defaultCategories.find((c) => c.parent === 'frozen')!;
    const c = choiceForCategory(sub, looks);
    expect(c).toMatchObject({ label: sub.name, categories: [sub.id], temp: 'frozen' });
    expect(c.icon).toBeTruthy();
  });

  it('there is no separate department chip: every chip is a category', () => {
    expect(chips.every((c) => c.kind === 'category' && c.categories.length === 1)).toBe(true);
  });
});

describe('tempFor', () => {
  it('is cold for frozen and dairy kinds, and nothing otherwise', () => {
    expect(tempFor(['frozen'])).toBe('frozen');
    expect(tempFor(['cheese'])).toBe('chilled');
    expect(tempFor(['produce', 'snacks'])).toBeUndefined();
    expect(tempFor([])).toBeUndefined();
  });
});

import { chipSelected, extraChoices, firstCategory, toggleChip } from './chips';

describe('saying what is on a shelf with chips', () => {
  const chips = chipChoices(defaultCategories, looks);
  const by = (key: string) => chips.find((c) => c.key === key)!;

  it('a chip is on when its category is stocked', () => {
    expect(chipSelected(by('cat:produce'), ['produce', 'snacks'])).toBe(true);
    expect(chipSelected(by('cat:dairy_eggs'), ['cheese'])).toBe(false);
    expect(chipSelected(by('cat:cheese'), ['dairy_eggs', 'cheese'])).toBe(true);
  });

  it('tapping an off chip adds its categories at the end, without repeats, and says if it is cold', () => {
    expect(toggleChip(['produce'], by('cat:snacks'))).toEqual({ ids: ['produce', 'snacks'] });
    expect(toggleChip(['cheese'], by('cat:dairy_eggs'))).toEqual({ ids: ['cheese', 'dairy_eggs'], temp: 'chilled' });
    expect(toggleChip([], by('cat:frozen'))).toEqual({ ids: ['frozen'], temp: 'frozen' });
  });

  it('tapping an on chip takes only its categories away', () => {
    expect(toggleChip(['produce', 'snacks'], by('cat:snacks'))).toEqual({ ids: ['produce'] });
    expect(toggleChip(['dairy_eggs', 'cheese', 'snacks'], by('cat:dairy_eggs'))).toEqual({ ids: ['cheese', 'snacks'] });
  });

  it('a subcategory added with More… shows as its own chip, so it can come off', () => {
    const sub = defaultCategories.find((c) => c.parent === 'frozen')!;
    const extras = extraChoices(['produce', sub.id], chips, defaultCategories, looks);
    expect(extras.map((c) => c.categories)).toEqual([[sub.id]]);
    expect(extraChoices(['produce'], chips, defaultCategories, looks)).toEqual([]);
  });

  it('the aisle brush takes one category: the chip’s', () => {
    expect(firstCategory(by('cat:dairy_eggs'))).toBe('dairy_eggs');
    expect(firstCategory(by('cat:snacks'))).toBe('snacks');
  });
});

import { placedKeys } from './chips';

describe('which chips are already on the map', () => {
  const chips = chipChoices(defaultCategories, looks);
  const place = (label: string, categories: string[]) => ({ label, categories });

  it('a part that stocks the kind, or is named for it, counts', () => {
    const keys = placedKeys([place('Aisle 3', ['snacks']), place('Produce', []), place('Shelf', ['dairy_eggs'])], chips);
    expect(keys.has('cat:snacks')).toBe(true);
    expect(keys.has('cat:produce')).toBe(true);
    expect(keys.has('cat:dairy_eggs')).toBe(true);
    expect(keys.has('cat:cheese')).toBe(false);
  });
  it('is case-insensitive about names, and empty for an empty store', () => {
    expect(placedKeys([place('  produce ', [])], chips).has('cat:produce')).toBe(true);
    expect(placedKeys([], chips).size).toBe(0);
  });
});

describe('chips to start stocking a blank store', () => {
  it('are the kinds of things on the lists, most first, counted by top-level kind', () => {
    const r = startChips(['dairy_milk', 'dairy_butter', 'produce_fruits', 'dairy_eggs_sub', undefined, 'snacks_chips'], defaultCategories, looks);
    expect(r.fromList).toBe(true);
    expect(r.choices.map((c) => c.key)).toEqual(['cat:dairy_eggs', 'cat:produce', 'cat:snacks']);
    expect(r.counts.get('cat:dairy_eggs')).toBe(3);
  });

  it('are the six most common kinds when no list item has one', () => {
    for (const kinds of [[], [undefined, undefined]]) {
      const r = startChips(kinds, defaultCategories, looks);
      expect(r.fromList).toBe(false);
      expect(r.choices.map((c) => c.key)).toEqual(COMMON_CATEGORY_IDS.map((id) => `cat:${id}`));
      expect(r.choices).toHaveLength(6);
    }
  });
});
