import { describe, expect, it } from 'vitest';
import { addOutline, newCategory, parseOutline } from './categoryTools';

describe('parseOutline', () => {
  it('indented lines are subcategories of the line above', () => {
    expect(parseOutline('Snacks\n  Chips\n  Nuts\nBakery\n\tRolls')).toEqual([
      { name: 'Snacks' }, { name: 'Chips', under: 'Snacks' }, { name: 'Nuts', under: 'Snacks' },
      { name: 'Bakery' }, { name: 'Rolls', under: 'Bakery' },
    ]);
  });
  it('drops bullets and blank lines; an indented first line is top-level', () => {
    expect(parseOutline('  Odd\n\n- Tea\n  - Green')).toEqual([{ name: 'Odd' }, { name: 'Tea' }, { name: 'Green', under: 'Tea' }]);
  });
});

describe('addOutline', () => {
  it('adds subcategories under their parent and skips what is there', () => {
    const first = addOutline([], 'Snacks\n  Chips\n  Nuts');
    expect(first.added).toBe(3);
    const snacks = first.categories.find((c) => c.name === 'Snacks')!;
    expect(first.categories.filter((c) => c.parent === snacks.id).map((c) => c.name)).toEqual(['Chips', 'Nuts']);
    const again = addOutline(first.categories, 'Snacks\n  Chips\n  Dips');
    expect(again.added).toBe(1);
    expect(again.categories.filter((c) => c.parent === snacks.id).map((c) => c.name)).toEqual(['Chips', 'Nuts', 'Dips']);
  });
  it('new top-level categories take unused colours', () => {
    const a = newCategory([], 'A');
    const b = newCategory([a], 'B');
    expect(a.color).not.toBe(b.color);
  });
});
