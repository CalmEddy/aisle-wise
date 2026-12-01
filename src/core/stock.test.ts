import { describe, expect, it } from 'vitest';
import { withHoldings } from './holdings';
import { dropAt, describeDrop, mismatchAt, moveSection, patchFor, placesStocking, putOn, restockOffer, strandedOn, takeOff } from './stock';
import { exactKey } from './geometry';
import type { Place, Product, StoreLayout } from './types';

const shelf = (id: string, categories: string[], extra: Partial<Place> = {}): Place =>
  ({ kind: 'shelf', id, label: id, orientation: 'vertical', x: 2, y: 2, length: 12, categories, ...extra } as Place);
const layout = (places: Place[]): StoreLayout =>
  ({ id: 's', name: 'S', width: 30, height: 20, entrance: { x: 1, y: 19 }, checkout: { x: 5, y: 19 }, places });
const at = (name: string, categoryId: string, placeId: string): Product => ({ id: name, name, categoryId, locations: { s: placeId } });

describe('where a drop lands on a shelf', () => {
  const a = shelf('a', ['canned_soup_broth', 'pasta_rice_grains']);
  it('takes the place of the section it is over', () => {
    expect(dropAt(a, 0.25)).toEqual({ kind: 'replace', index: 0 });
    expect(dropAt(a, 0.75)).toEqual({ kind: 'replace', index: 1 });
  });
  it('goes in between near a boundary or at an end', () => {
    expect(dropAt(a, 0.01)).toEqual({ kind: 'insert', index: 0 });
    expect(dropAt(a, 0.5)).toEqual({ kind: 'insert', index: 1 });
    expect(dropAt(a, 0.99)).toEqual({ kind: 'insert', index: 2 });
  });
  it('an empty shelf takes it as its first', () => {
    expect(dropAt(shelf('e', []), 0.5)).toEqual({ kind: 'insert', index: 0 });
  });
  it('follows sections sized from where things were found', () => {
    const sized = { ...a, sections: [{ categoryId: 'canned_soup_broth', from: 0, to: 0.8, at: 0.4 }, { categoryId: 'pasta_rice_grains', from: 0.8, to: 1, at: 0.9 }] } as Place;
    expect(dropAt(sized, 0.5)).toEqual({ kind: 'replace', index: 0 });
  });
});

describe('putting a category on a shelf', () => {
  const a = shelf('a', ['canned_soup_broth', 'pasta_rice_grains'], { guess: true });
  it('cereal dropped on the canned soup takes its place, and soup stays off', () => {
    const p = putOn(a, { kind: 'replace', index: 0 }, ['breakfast_cereal']);
    expect(p.categories).toEqual(['breakfast_cereal', 'pasta_rice_grains']);
    expect(p.hides).toEqual(['canned_soup_broth']);
    expect(p).toHaveProperty('guess', undefined);
  });
  it('goes in between without taking anything out', () => {
    const p = putOn(a, { kind: 'insert', index: 1 }, ['breakfast_cereal']);
    expect(p.categories).toEqual(['canned_soup_broth', 'breakfast_cereal', 'pasta_rice_grains']);
    expect(p.hides).toEqual([]);
  });
  it('one already there moves, rather than being there twice', () => {
    expect(putOn(a, { kind: 'replace', index: 0 }, ['pasta_rice_grains']).categories).toEqual(['pasta_rice_grains']);
    expect(putOn(a, { kind: 'insert', index: 0 }, ['pasta_rice_grains']).categories).toEqual(['pasta_rice_grains', 'canned_soup_broth']);
  });
  it('a department with several kinds takes the place with all of them; a cold one says fridge', () => {
    const p = putOn(a, { kind: 'replace', index: 1 }, ['dairy_eggs', 'cheese'], 'chilled');
    expect(p.categories).toEqual(['canned_soup_broth', 'dairy_eggs', 'cheese']);
    expect(p.temp).toBe('chilled');
    expect(putOn({ ...a, temp: 'frozen' } as Place, { kind: 'insert', index: 0 }, ['dairy_eggs'], 'chilled').temp).toBeUndefined();
  });
  it('taking what was put back on lifts its hide', () => {
    const b = shelf('b', ['pasta_rice_grains'], { hides: ['breakfast_cereal'] });
    expect(putOn(b, { kind: 'insert', index: 1 }, ['breakfast_cereal']).hides).toEqual([]);
  });
  it('takes one off', () => {
    const p = takeOff(a, 0);
    expect(p).toMatchObject({ categories: ['pasta_rice_grains'], hides: ['canned_soup_broth'] });
  });
});

describe('moving sections', () => {
  const a = shelf('a', ['canned_soup_broth', 'pasta_rice_grains']);
  const b = shelf('b', ['breakfast_cereal', 'snacks_chips']);
  it('on the same shelf, onto a section swaps; between moves', () => {
    expect(moveSection(a, 0, a, { kind: 'replace', index: 1 }).a.categories).toEqual(['pasta_rice_grains', 'canned_soup_broth']);
    expect(moveSection(a, 0, a, { kind: 'insert', index: 2 }).a.categories).toEqual(['pasta_rice_grains', 'canned_soup_broth']);
    expect(moveSection(a, 0, a, { kind: 'insert', index: 1 })).toEqual({});
  });
  it('to another shelf, onto a section swaps the two', () => {
    const m = moveSection(a, 0, b, { kind: 'replace', index: 1 });
    expect(m.a.categories).toEqual(['snacks_chips', 'pasta_rice_grains']);
    expect(m.b.categories).toEqual(['breakfast_cereal', 'canned_soup_broth']);
  });
  it('to another shelf, between moves it there', () => {
    const m = moveSection(a, 0, b, { kind: 'insert', index: 0 });
    expect(m.a.categories).toEqual(['pasta_rice_grains']);
    expect(m.b.categories).toEqual(['canned_soup_broth', 'breakfast_cereal', 'snacks_chips']);
  });
});

describe('what the stack means for items', () => {
  const a = withHoldings(layout([shelf('a', ['canned_soup_broth', 'pasta_rice_grains'])]), []).places[0];
  const items = [at('Tomato soup', 'canned_soup_broth', 'a'), at('Penne', 'pasta_rice_grains', 'a'), { id: 'x', name: 'Rice', categoryId: 'pasta_rice_grains' } as Product];
  it('items saved on the shelf whose kind is replaced are named', () => {
    const next = putOn(a, { kind: 'replace', index: 0 }, ['breakfast_cereal']).categories;
    expect(strandedOn('s', a, next, items).map((p) => p.name)).toEqual(['Tomato soup']);
  });
  it('a kind still stocked (as its category) is not stranded', () => {
    const next = ['canned_jarred', 'pasta_rice_grains'];
    expect(strandedOn('s', a, next, items)).toEqual([]);
  });
  it('the shelf no longer holds the replaced kind from its items', () => {
    const l = layout([shelf('a', ['canned_soup_broth'])]);
    const shown = withHoldings(l, items.slice(0, 1)).places[0];
    const p = putOn(shown, { kind: 'replace', index: 0 }, ['breakfast_cereal']);
    const after = withHoldings({ ...l, places: [{ ...l.places[0], ...p } as Place] }, items.slice(0, 1)).places[0];
    expect(after.categories).toEqual(['breakfast_cereal']);
  });
  it('items of a kind put on the section of something else are noticed', () => {
    expect(mismatchAt(a, 0.2, 'breakfast_cereal')).toEqual({ index: 0, was: 'canned_soup_broth' });
    expect(mismatchAt(a, 0.2, 'canned_soup_broth')).toBeUndefined();
    expect(mismatchAt(a, 0.2, undefined)).toBeUndefined();
  });
  it('names the places that stock a chip', () => {
    const l = layout([a, shelf('b', ['breakfast_cereal'])]);
    expect(placesStocking(l, { categories: ['breakfast_cereal'] }).map((p) => p.id)).toEqual(['b']);
    expect(placesStocking(l, { categories: [] })).toEqual([]);
  });
  it('words for a drop', () => {
    const name = (id: string) => id;
    expect(describeDrop(a, { kind: 'replace', index: 0 }, name, 'Cereal')).toBe('Cereal replaces canned_soup_broth');
    expect(describeDrop(a, { kind: 'insert', index: 1 }, name, 'Cereal')).toBe('Cereal goes after canned_soup_broth');
    expect(patchFor(a, ['pasta_rice_grains']).hides).toEqual(['canned_soup_broth']);
  });
});

describe('offering to restock when an item is put on a section of another kind', () => {
  const a = shelf('a', ['canned_soup_broth', 'pasta_rice_grains']);
  it('offers to add a section of the item’s kind beside the one under an exact spot, keeping that one', () => {
    const offer = restockOffer(a, exactKey('a', { u: 0.2, v: 0.5 }), 'breakfast_cereal_sub');
    expect(offer).toMatchObject({ index: 0, was: 'canned_soup_broth' });
    expect(offer!.patch.categories).toEqual(['canned_soup_broth', 'breakfast_cereal_sub', 'pasta_rice_grains']);
  });
  it('says nothing for a kind the place stocks, a spot that is not exact, or an item with no kind', () => {
    expect(restockOffer(a, exactKey('a', { u: 0.2, v: 0.5 }), 'canned_soup_broth')).toBeUndefined();
    expect(restockOffer(a, 'a', 'breakfast_cereal_sub')).toBeUndefined();
    expect(restockOffer(a, exactKey('a', { u: 0.2, v: 0.5 }), undefined)).toBeUndefined();
  });
});
