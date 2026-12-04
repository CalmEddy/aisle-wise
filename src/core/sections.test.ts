import { describe, expect, it } from 'vitest';
import { chipsOf, groupStack, groupMiddle, otherSide, placeInSection, planDrop, sectionAt, sectionOrder, stackOf, type Group, type Plan } from './sections';
import type { Place } from './types';

const PARENT: Record<string, string> = { chicken: 'meat', pork: 'meat', beef: 'meat', oatmeal: 'breakfast', cereal: 'breakfast', milk: 'dairy', soup: 'canned' };
const parent = (id: string) => PARENT[id];
const names = (id: string) => id[0].toUpperCase() + id.slice(1);
const ok = (p: Plan) => { if (!p.ok) throw new Error(p.text); return p; };
const stack = ['produce', 'chicken', 'pork', 'breakfast'];

describe('sections', () => {
  it('groups consecutive entries of one category, with chips for the subcategories', () => {
    const g = groupStack(stack, parent);
    expect(g.map((x) => [x.top, x.all, chipsOf(x)])).toEqual([['produce', true, []], ['meat', false, ['chicken', 'pork']], ['breakfast', true, []]]);
    expect(stackOf(g)).toEqual(stack);
  });

  it('a whole category absorbs its chips', () => {
    expect(groupStack(['meat', 'chicken'], parent)).toEqual([{ top: 'meat', ids: ['meat', 'chicken'], all: true }]);
  });

  it('a category dropped in a gap makes a section; on a different section it goes beside it, never replacing', () => {
    const gs = groupStack(stack, parent);
    const gap = ok(planDrop(gs, { kind: 'cat', ids: ['dairy'] }, { type: 'gap', index: 1 }, parent, names));
    expect(stackOf(gap.groups)).toEqual(['produce', 'dairy', 'chicken', 'pork', 'breakfast']);
    expect(gap.text).toBe('New section Dairy between Produce and Meat.');
    const on = ok(planDrop(gs, { kind: 'cat', ids: ['dairy'] }, { type: 'sec', index: 1, zone: 'right', edge: false }, parent, names));
    expect(stackOf(on.groups)).toEqual(['produce', 'chicken', 'pork', 'dairy', 'breakfast']);
  });

  it('a subcategory in a gap makes the parent section with the chip; on its own section it adds a chip', () => {
    const gs = groupStack(stack, parent);
    const gap = ok(planDrop(gs, { kind: 'sub', id: 'milk' }, { type: 'gap', index: 3 }, parent, names));
    expect(gap.groups[3]).toEqual({ top: 'dairy', ids: ['milk'], all: false });
    const chip = ok(planDrop(gs, { kind: 'sub', id: 'beef' }, { type: 'sec', index: 1, zone: 'left', edge: false }, parent, names));
    expect(stackOf(chip.groups)).toEqual(['produce', 'chicken', 'pork', 'beef', 'breakfast']);
    // beside the same kind it joins instead of making a twin
    const next = ok(planDrop(gs, { kind: 'sub', id: 'beef' }, { type: 'gap', index: 2 }, parent, names));
    expect(next.op).toBe('chip');
    expect(next.groups).toHaveLength(3);
  });

  it('refuses duplicates and chips on a whole category', () => {
    const gs = groupStack(stack, parent);
    expect(planDrop(gs, { kind: 'sub', id: 'pork' }, { type: 'sec', index: 1, zone: 'left', edge: false }, parent, names).ok).toBe(false);
    expect(planDrop(gs, { kind: 'cat', ids: ['meat'] }, { type: 'sec', index: 1, zone: 'left', edge: false }, parent, names).ok).toBe(false);
    expect(planDrop(gs, { kind: 'sub', id: 'oatmeal' }, { type: 'sec', index: 2, zone: 'left', edge: false }, parent, names).ok).toBe(false);
  });

  it('moves a section between others, and not to where it is', () => {
    const gs = groupStack(stack, parent);
    const m = ok(planDrop(gs, { kind: 'section', index: 2 }, { type: 'gap', index: 0 }, parent, names));
    expect(m.groups.map((g) => g.top)).toEqual(['breakfast', 'produce', 'meat']);
    expect(planDrop(gs, { kind: 'section', index: 1 }, { type: 'gap', index: 2 }, parent, names).ok).toBe(false);
  });

  it('an item goes on any section, whatever it is; an odd one says so', () => {
    const gs = groupStack(stack, parent);
    const fits = ok(planDrop(gs, { kind: 'item', itemId: 'p', categoryId: 'pork' }, { type: 'sec', index: 1, zone: 'left', edge: false }, parent, names, 'Pork chops'));
    expect(fits.text).toMatch(/Save Pork chops on Meat/);
    const odd = ok(planDrop(gs, { kind: 'item', itemId: 'p', categoryId: 'milk' }, { type: 'sec', index: 2, zone: 'left', edge: false }, parent, names, 'Whole milk'));
    expect(odd.op).toBe('save');
    expect(odd.text).toMatch(/shelved here/);
    expect(odd.groups).toEqual(gs);
  });

  it('an item in a gap, or on a section edge, makes a section of its kind with the item saved there', () => {
    const gs = groupStack(['soup'], parent);
    const gap = ok(planDrop(gs, { kind: 'item', itemId: 'p', categoryId: 'milk' }, { type: 'gap', index: 1 }, parent, names, 'Whole milk'));
    expect(gap.op).toBe('insertSave');
    expect(gap.groups.map((g) => [g.top, g.ids])).toEqual([['canned', ['soup']], ['dairy', ['dairy']]]);
    expect(gap.groups[1].auto).toBe(true);
    expect(gap.saveOn).toBe(1);
    expect(gap.text).toBe('New section Dairy after Canned, with Whole milk saved on it. Not in the cart.');
    const edge = ok(planDrop(gs, { kind: 'item', itemId: 'p', categoryId: 'milk' }, { type: 'sec', index: 0, zone: 'left', edge: true }, parent, names, 'Whole milk'));
    expect(edge.groups[0].top).toBe('dairy');
    expect(edge.saveOn).toBe(0);
  });

  it('an item whose kind has a section is saved on that section, with no chip added', () => {
    const gs = groupStack(['chicken'], parent);
    const p = ok(planDrop(gs, { kind: 'item', itemId: 'p', categoryId: 'pork' }, { type: 'gap', index: 1 }, parent, names, 'Pork chops'));
    expect(p.op).toBe('save');
    expect(p.groups[0].ids).toEqual(['chicken']);
    expect(p.saveOn).toBe(0);
  });

  it('finds the section at a spot along a place', () => {
    const gs: Group[] = groupStack(stack, parent);
    expect([0, 0.2, 0.3, 0.6, 0.9].map((u) => sectionAt(gs, u))).toEqual([0, 0, 1, 1, 2]);
    expect(groupMiddle(gs, 1)).toBe(0.5);
    expect(sectionAt([], 0.5)).toBeUndefined();
  });

  it('steps through aisles, left then right, then other places; finds the other side', () => {
    const shelf = (id: string, x: number): any => ({ kind: 'shelf', id, label: id, x, y: 4, orientation: 'vertical', length: 8, categories: [] });
    const l = {
      places: [shelf('b', 6), shelf('a', 3), shelf('c', 12), shelf('d', 15), { kind: 'area', id: 'z', label: 'Z', x: 0, y: 0, w: 2, h: 2, categories: [] } as any],
      aisles: [
        { id: 'a2', label: 'Aisle 2', x: 13, y: 4, w: 2, h: 8, lo: ['c'], hi: ['d'] },
        { id: 'a1', label: 'Aisle 1', x: 4, y: 4, w: 2, h: 8, lo: ['a'], hi: ['b'] },
      ],
    };
    expect(sectionOrder(l)).toEqual(['a', 'b', 'c', 'd', 'z']);
    expect(otherSide(l, 'a')).toMatchObject({ side: 'left', aisle: 'Aisle 1', other: { id: 'b' } });
    expect(otherSide(l, 'd')).toMatchObject({ side: 'right', other: { id: 'c' } });
    expect(otherSide(l, 'z')).toBeUndefined();
  });

  it('puts an item in the section of its kind, or adds that section', () => {
    const shelf = (categories: string[]): Place => ({
      kind: 'shelf', id: 's', label: '2L', orientation: 'vertical', x: 1, y: 1, length: 8, categories,
    });
    const there = placeInSection(shelf(['produce', 'breakfast']), 'oatmeal', parent);
    expect(there.patch).toBeUndefined();
    expect(there.categoryId).toBe('breakfast');
    expect(there.key).toBe('s@0.75,0.5');
    const added = placeInSection(shelf(['produce']), 'oatmeal', parent);
    expect(added.patch?.categories).toEqual(['produce', 'breakfast']);
    expect(added.categoryId).toBe('breakfast');
    expect(added.key).toBe('s@0.75,0.5');
    expect(placeInSection(shelf(['produce']), undefined, parent).key).toBe('s');
  });
});
