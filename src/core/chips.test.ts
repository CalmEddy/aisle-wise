import { describe, expect, it } from 'vitest';
import { defaultCategories } from './categories';
import { chipChoices, choiceForCategory, tempFor } from './chips';

const looks = new Map(defaultCategories.filter((c) => !c.parent).map((c) => [c.id, { color: c.color, icon: c.icon }]));

describe('chips for naming a part of the store', () => {
  const chips = chipChoices(defaultCategories, looks);
  const by = (key: string) => chips.find((c) => c.key === key)!;

  it('start with the departments, then the categories no department covers', () => {
    expect(chips.slice(0, 9).map((c) => c.label)).toEqual(['Produce', 'Floral', 'Bakery', 'Deli', 'Meat', 'Seafood', 'Dairy', 'Frozen', 'Pharmacy']);
    expect(chips.slice(0, 9).every((c) => c.kind === 'dept')).toBe(true);
    expect(chips.slice(9).every((c) => c.kind === 'category')).toBe(true);
  });

  it('do not offer the same thing twice (a category a department covers is not a second chip)', () => {
    const covered = ['produce', 'bakery_bread', 'deli', 'meat_seafood', 'dairy_eggs', 'cheese', 'frozen'];
    for (const id of covered) expect(chips.some((c) => c.key === `cat:${id}`), id).toBe(false);
    expect(new Set(chips.map((c) => c.key)).size).toBe(chips.length);
  });

  it('cover every top-level category one way or the other', () => {
    const tops = defaultCategories.filter((c) => !c.parent).map((c) => c.id);
    const stocked = new Set(chips.flatMap((c) => c.categories));
    for (const id of tops) expect(stocked.has(id), id).toBe(true);
  });

  it('one tap says what it stocks, and whether it is cold', () => {
    expect(by('dept:produce')).toMatchObject({ label: 'Produce', categories: ['produce'] });
    expect(by('dept:produce').temp).toBeUndefined();
    expect(by('dept:frozen').temp).toBe('frozen');
    expect(by('dept:dairy')).toMatchObject({ categories: ['dairy_eggs', 'cheese'], temp: 'chilled' });
    expect(by('cat:snacks')).toMatchObject({ label: 'Snacks & Candy', categories: ['snacks'] });
    expect(by('cat:snacks').temp).toBeUndefined();
  });

  it('give each chip its icon and colour', () => {
    expect(by('dept:produce').icon).toBe('🥬');
    expect(by('dept:produce').color).toBeTruthy();
    expect(by('cat:snacks').icon).toBe('🥨');
  });

  it('More…: any category, including subcategories, becomes a chip with its parent’s look', () => {
    const sub = defaultCategories.find((c) => c.parent === 'frozen')!;
    const c = choiceForCategory(sub, looks);
    expect(c).toMatchObject({ label: sub.name, categories: [sub.id], temp: 'frozen' });
    expect(c.icon).toBeTruthy();
  });

  it('floral has no categories, so it only names the part', () => {
    expect(by('dept:floral')).toMatchObject({ label: 'Floral', categories: [] });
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

  it('a chip is on when all of its categories are stocked; Floral never is', () => {
    expect(chipSelected(by('dept:produce'), ['produce', 'snacks'])).toBe(true);
    expect(chipSelected(by('dept:dairy'), ['dairy_eggs'])).toBe(false);
    expect(chipSelected(by('dept:dairy'), ['dairy_eggs', 'cheese'])).toBe(true);
    expect(chipSelected(by('dept:floral'), ['produce'])).toBe(false);
  });

  it('tapping an off chip adds its categories at the end, without repeats, and says if it is cold', () => {
    expect(toggleChip(['produce'], by('cat:snacks'))).toEqual({ ids: ['produce', 'snacks'] });
    expect(toggleChip(['cheese'], by('dept:dairy'))).toEqual({ ids: ['cheese', 'dairy_eggs'], temp: 'chilled' });
    expect(toggleChip([], by('dept:frozen'))).toEqual({ ids: ['frozen'], temp: 'frozen' });
  });

  it('tapping an on chip takes only its categories away', () => {
    expect(toggleChip(['produce', 'snacks'], by('cat:snacks'))).toEqual({ ids: ['produce'] });
    expect(toggleChip(['dairy_eggs', 'cheese', 'snacks'], by('dept:dairy'))).toEqual({ ids: ['snacks'] });
  });

  it('a subcategory added with More… shows as its own chip, so it can come off', () => {
    const sub = defaultCategories.find((c) => c.parent === 'frozen')!;
    const extras = extraChoices(['produce', sub.id], chips, defaultCategories, looks);
    expect(extras.map((c) => c.categories)).toEqual([[sub.id]]);
    expect(extraChoices(['produce'], chips, defaultCategories, looks)).toEqual([]);
  });

  it('the aisle brush takes one category: a chip’s first, or none for Floral', () => {
    expect(firstCategory(by('dept:dairy'))).toBe('dairy_eggs');
    expect(firstCategory(by('cat:snacks'))).toBe('snacks');
    expect(firstCategory(by('dept:floral'))).toBeUndefined();
  });
});

import { placedKeys } from './chips';

describe('which chips are already on the map', () => {
  const chips = chipChoices(defaultCategories, looks);
  const place = (label: string, categories: string[]) => ({ label, categories });

  it('a part that stocks the kind, or is named for it, counts', () => {
    const keys = placedKeys([place('Aisle 3', ['snacks']), place('Floral', []), place('Dairy', ['dairy_eggs', 'cheese'])], chips);
    expect(keys.has('cat:snacks')).toBe(true);
    expect(keys.has('dept:floral')).toBe(true);
    expect(keys.has('dept:dairy')).toBe(true);
    expect(keys.has('dept:produce')).toBe(false);
  });
  it('needs all of a department’s categories (Dairy with only dairy_eggs is not there yet)', () => {
    expect(placedKeys([place('Shelf 1', ['dairy_eggs'])], chips).has('dept:dairy')).toBe(false);
  });
  it('is case-insensitive about names, and empty for an empty store', () => {
    expect(placedKeys([place('  produce ', [])], chips).has('dept:produce')).toBe(true);
    expect(placedKeys([], chips).size).toBe(0);
  });
});
