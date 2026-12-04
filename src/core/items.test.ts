import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { itemMatches, quickAddItems, swipeDirection, swipeRelease } from './items';
import type { Category, Product, StoreLayout } from './types';

const cats: Category[] = [{ id: 'dairy_eggs', name: 'Dairy & Eggs' }, { id: 'bakery_bread', name: 'Bakery & Bread' }];
const products: Product[] = [
  { id: 'milk', name: 'Milk', categoryId: 'dairy_eggs' },
  { id: 'bread', name: 'Bread', categoryId: 'bakery_bread', notAt: ['s'] },
  { id: 'odd', name: 'Mystery' },
];
const catalog = new Catalog(products, cats);
const layout = { id: 's', name: 'S', width: 10, height: 10, entrance: { x: 0, y: 0 }, checkout: { x: 1, y: 0 },
  places: [{ kind: 'area', id: 'a', label: 'Dairy', x: 2, y: 2, w: 3, h: 3, categories: ['dairy_eggs'] }] } as StoreLayout;

describe('quick add on the Items tab', () => {
  it('adds new names, finds existing ones, guesses categories', () => {
    const r = quickAddItems(' oat milk , kombucha,MILK, Kombucha ,', catalog);
    expect(r.existing.map((p) => p.id)).toEqual(['milk']);
    expect(r.created.map((p) => [p.name, p.categoryId])).toEqual([['Oat milk', 'dairy_eggs'], ['Kombucha', undefined]]);
  });

  it('filters', () => {
    const ids = (f: Parameters<typeof itemMatches>[1], onList = new Set<string>()) =>
      products.filter((p) => itemMatches(p, f, layout, catalog, onList)).map((p) => p.id);
    expect(ids('all')).toEqual(['milk', 'bread', 'odd']);
    expect(ids('place')).toEqual(['odd']); // bread isn't sold here; milk is in Dairy
    expect(ids('nocat')).toEqual(['odd']);
    expect(ids('notsold')).toEqual(['bread']);
    expect(ids('list', new Set(['bread']))).toEqual(['bread']);
  });
});

describe('swipes', () => {
  it('tells swipes from scrolling', () => {
    expect(swipeDirection(4, 3)).toBe('undecided');
    expect(swipeDirection(20, 4)).toBe('swipe');
    expect(swipeDirection(-20, 6)).toBe('swipe');
    expect(swipeDirection(8, 30)).toBe('scroll');
    expect(swipeDirection(15, 15)).toBe('scroll');
  });
  it('decides what letting go does', () => {
    expect(swipeRelease(90)).toBe('right');
    expect(swipeRelease(30)).toBe('none');
    expect(swipeRelease(-20)).toBe('none');
    expect(swipeRelease(-50)).toBe('reveal');
  });
});

describe('amounts and notes', () => {
  it('reads counts, units and notes off typed names', async () => {
    const { parseAmount, withAmount } = await import('./items');
    expect(parseAmount('2 milk')).toEqual({ name: 'milk', qty: 2 });
    expect(parseAmount('milk x3')).toEqual({ name: 'milk', qty: 3 });
    expect(parseAmount('2x Milk')).toEqual({ name: 'Milk', qty: 2 });
    expect(parseAmount('Eggs ×12')).toEqual({ name: 'Eggs', qty: 12 });
    expect(parseAmount('2 lb ground beef')).toEqual({ name: 'ground beef', note: '2 lb' });
    expect(parseAmount('1 bag of flour')).toEqual({ name: 'flour', note: '1 bag' });
    expect(parseAmount('bread (wholemeal)')).toEqual({ name: 'bread', note: 'wholemeal' });
    expect(parseAmount('3 yogurt (vanilla)')).toEqual({ name: 'yogurt', qty: 3, note: 'vanilla' });
    // Names that only look like amounts.
    expect(parseAmount('2% milk')).toEqual({ name: '2% milk' });
    expect(parseAmount('1 milk')).toEqual({ name: 'milk' });
    expect(parseAmount('7up')).toEqual({ name: '7up' });
    expect(parseAmount('V8')).toEqual({ name: 'V8' });
    expect(withAmount('Milk', { qty: 2, note: 'skim' })).toBe('2 Milk (skim)');
    expect(parseAmount(withAmount('Ground beef', { note: '2 lb' }))).toEqual({ name: 'Ground beef', note: '2 lb' });
  });

  it('formats qty, unit and price for list rows', async () => {
    const { qtyUnitPriceText, formatPrice, parsePrice, unitLabel } = await import('./items');
    expect(unitLabel('box')).toBe('box');
    expect(unitLabel('each')).toBeUndefined();
    expect(formatPrice(3.5)).toMatch(/\$3\.50/);
    expect(parsePrice('$3.49')).toBe(3.49);
    expect(parsePrice('')).toBeUndefined();
    expect(qtyUnitPriceText({ qty: 2, unit: 'box', price: 3.49 })).toMatch(/×2 box/);
    // Viewed price is the line total (unit × qty).
    expect(qtyUnitPriceText({ qty: 2, unit: 'box', price: 3.49 })).toMatch(/\$6\.98/);
    expect(qtyUnitPriceText({ qty: 2, unit: 'box', price: 3.49 }, { lineTotal: false })).toMatch(/\$3\.49/);
    expect(qtyUnitPriceText({ qty: 2, price: 3.49 }, { price: false })).toBe('×2');
    expect(qtyUnitPriceText({})).toBe('');
    expect(qtyUnitPriceText({ unit: 'bag', price: 1 })).toMatch(/×1 bag/);
  });
});

describe('list sort', () => {
  it('resolves listSort from new or legacy display settings', async () => {
    const { resolveListSort } = await import('../display');
    expect(resolveListSort({})).toBe('nearest');
    expect(resolveListSort({ groupList: true })).toBe('nearest'); // legacy route → nearest
    expect(resolveListSort({ listSort: 'route' })).toBe('nearest');
    expect(resolveListSort({ groupList: false, listSort: 'alpha' })).toBe('alpha');
    expect(resolveListSort({ listSort: 'category' })).toBe('category');
  });

  it('resolves Items catalog sort and group defaults', async () => {
    const { resolveItemsSort, resolveItemsGroupByCategory } = await import('../display');
    expect(resolveItemsSort({})).toBe('category');
    expect(resolveItemsSort({ itemsSort: 'alpha' })).toBe('alpha');
    expect(resolveItemsSort({ itemsSort: 'category' })).toBe('category');
    expect(resolveItemsGroupByCategory({})).toBe(true);
    expect(resolveItemsGroupByCategory({ itemsGroupByCategory: false })).toBe(false);
    expect(resolveItemsGroupByCategory({ itemsGroupByCategory: true })).toBe(true);
  });

  it('qtyUnitPriceText can omit the ×N when a stepper is shown', async () => {
    const { qtyUnitPriceText } = await import('./items');
    expect(qtyUnitPriceText({ qty: 3, unit: 'bag' })).toMatch(/×3 bag/);
    expect(qtyUnitPriceText({ qty: 3, unit: 'bag' }, { qty: false })).toBe('bag');
    expect(qtyUnitPriceText({ qty: 3 }, { qty: false })).toBe('');
  });
});

describe('typing a price like a till', () => {
  it('assumes the point two places from the end', async () => {
    const { centsText } = await import('./items');
    expect(['1', '11', '111', '1111'].map((t) => centsText(t))).toEqual(['0.01', '0.11', '1.11', '11.11']);
    // Typing into what the box already shows (0.01 then a 1) and backspacing both keep the digits.
    expect(centsText('0.011')).toBe('0.11');
    expect(centsText('1.1')).toBe('0.11');
    expect(centsText('0.0')).toBe('');
    expect(centsText('')).toBe('');
  });
  it('takes an amount typed with its own point as it is', async () => {
    const { literalText } = await import('./items');
    expect(literalText('12.5')).toBe('12.5');
    expect(literalText('3.')).toBe('3.');
    expect(literalText('3.456')).toBe('3.45');
    expect(literalText('1,5')).toBe('1.5');
    expect(literalText('.5')).toBe('0.5');
  });
});
