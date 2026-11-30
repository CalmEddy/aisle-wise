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
