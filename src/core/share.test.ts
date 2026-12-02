import { describe, expect, it } from 'vitest';
import { Catalog } from './catalog';
import { defaultCategories, defaultProducts } from './categories';
import { demoLayout } from './demoLayout';
import {
  applyBothShare, applyListShare, applyStoreShare, buildBothShare, buildListShare, buildShare, buildStoreShare,
  decodeShare, encodeShare, shareFromHash, type Data,
} from './share';
import type { Product } from './types';

const fresh = (): Data => ({ items: [], products: defaultProducts, categories: defaultCategories, layouts: [demoLayout] });

describe('share links', () => {
  it('round-trips a store through a compact link', async () => {
    const share = buildStoreShare(demoLayout, new Catalog(defaultProducts, defaultCategories));
    const text = await encodeShare(share);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(text.length).toBeLessThan(3000);
    expect(await decodeShare(text)).toEqual(share);
    expect(shareFromHash(`#share=${text}`)).toBe(text);
  });

  it('rejects damaged links', async () => {
    await expect(decodeShare('not-a-share')).rejects.toThrow();
    await expect(decodeShare(await encodeShare({ v: 1, kind: 'store', items: [] } as never))).rejects.toThrow();
  });

  it('round-trips a list+store share', async () => {
    const catalog = new Catalog(defaultProducts, defaultCategories);
    const share = buildBothShare(
      [{ id: '1', name: 'Milk', done: false }, { id: '2', name: 'Bread', done: false }],
      demoLayout,
      catalog,
    );
    expect(share.kind).toBe('both');
    expect(share.list.items.map((i) => i.name).sort()).toEqual(['Bread', 'Milk']);
    const text = await encodeShare(share);
    expect(await decodeShare(text)).toEqual(share);
  });

  it('buildShare picks list, store, or both from the chooser', () => {
    const catalog = new Catalog(defaultProducts, defaultCategories);
    const items = [{ id: '1', name: 'Milk', done: false }];
    expect(buildShare({ includeList: true, includeMap: false, items, layout: demoLayout, catalog }).kind).toBe('list');
    expect(buildShare({ includeList: false, includeMap: true, items, layout: demoLayout, catalog }).kind).toBe('store');
    expect(buildShare({ includeList: true, includeMap: true, items, layout: demoLayout, catalog }).kind).toBe('both');
  });
});

describe('sharing a list', () => {
  it('adds new items, skips ones already on the list, and learns unknown items', () => {
    const sender = new Catalog([...defaultProducts, { id: 'k', name: 'Kombucha', categoryId: 'beverages_soda' }], defaultCategories);
    const share = buildListShare([
      { id: '1', name: 'milk', done: false },
      { id: '2', name: 'Kombucha', done: false, productId: 'k' },
      { id: '3', name: 'bread', done: true },
    ], sender);
    expect(share.items).toEqual([{ name: 'Milk', category: 'Milk' }, { name: 'Kombucha', category: 'Soda' }]);

    const mine = { ...fresh(), items: [{ id: 'x', name: 'Milk', done: false }] };
    const result = applyListShare(share, mine);
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(1);
    const kombucha = result.products.find((p) => p.name === 'Kombucha')!;
    expect(kombucha.categoryId).toBe('beverages_tea'); // a starter item here: its own category, not the sender's
    expect(result.items[result.items.length - 1]).toMatchObject({ name: 'Kombucha', productId: kombucha.id });

    // Onto a named list: tag copies and only skip duplicates on that list.
    const onto = applyListShare(share, { ...fresh(), items: [{ id: 'x', name: 'Milk', done: false }] }, 'party');
    expect(onto.added).toBe(2);
    expect(onto.skipped).toBe(0);
    expect(onto.items.filter((i) => i.listId === 'party')).toHaveLength(2);
  });
});

describe('a store card’s details in a share', () => {
  it('keeps the address and place but never the private notes', () => {
    const layout = { ...demoLayout, address: '1 Main St', notes: 'Use the side door', geo: { lat: 1, lon: 2 } };
    const share = buildStoreShare(layout, new Catalog(defaultProducts, defaultCategories));
    expect(share.layout.address).toBe('1 Main St');
    expect(share.layout.geo).toEqual({ lat: 1, lon: 2 });
    expect('notes' in share.layout).toBe(false);
    expect(layout.notes).toBe('Use the side door');
  });
});

describe('sharing a store', () => {
  const senderProducts: Product[] = defaultProducts.map((p) =>
    p.name === 'Milk' ? { ...p, locations: { demo: 'a3' } } : p.name === 'Pretzels' ? { ...p, notAt: ['demo'] } : p);
  const share = buildStoreShare(demoLayout, new Catalog(senderProducts, defaultCategories));

  it('only sends item info for that store', () => {
    expect(share.items).toEqual([
      { name: 'Milk', category: 'Milk', at: 'a3' },
      { name: 'Pretzels', category: 'Popcorn, Pretzels & Jerky', notAvailable: true },
    ]);
  });

  it('adds the store with its item locations', () => {
    const result = applyStoreShare(share, fresh());
    const added = result.layouts.find((l) => l.id === result.layoutId)!;
    expect(added.name).toBe('Sample store (shared)');
    expect(result.products.find((p) => p.name === 'Milk')!.locations?.[result.layoutId]).toBe('a3');
    expect(result.products.find((p) => p.name === 'Pretzels')!.notAt).toEqual([result.layoutId]);
  });

  it('carries "aisle 7, left" answers with the store', () => {
    const withClue = defaultProducts.map((p) => (p.name === 'Bread' ? { ...p, clues: { demo: { kind: 'aisle' as const, aisle: '7', side: 'L' as const } } } : p));
    const s2 = buildStoreShare(demoLayout, new Catalog(withClue, defaultCategories));
    expect(s2.items).toContainEqual({ name: 'Bread', category: 'Sandwich Bread', clue: { kind: 'aisle', aisle: '7', side: 'L' } });
    const result = applyStoreShare(s2, fresh());
    expect(result.products.find((p) => p.name === 'Bread')!.clues?.[result.layoutId]).toEqual({ kind: 'aisle', aisle: '7', side: 'L' });
  });

  it('carries store prices with the store', () => {
    const priced = defaultProducts.map((p) => (p.name === 'Milk'
      ? { ...p, prices: { demo: { amount: 3.49, at: '2026-01-01T00:00:00.000Z' } } }
      : p));
    const s2 = buildStoreShare(demoLayout, new Catalog(priced, defaultCategories));
    expect(s2.items).toContainEqual({
      name: 'Milk',
      category: 'Milk',
      price: { amount: 3.49, at: '2026-01-01T00:00:00.000Z' },
    });
    const result = applyStoreShare(s2, fresh());
    expect(result.products.find((p) => p.name === 'Milk')!.prices?.[result.layoutId]).toEqual({
      amount: 3.49,
      at: '2026-01-01T00:00:00.000Z',
    });
  });

  it('maps categories by name when ids differ, creating missing ones', () => {
    const renamed = { ...share, categories: share.categories.map((c) => ({ ...c, id: `their-${c.id}` })) };
    renamed.layout = { ...share.layout, places: share.layout.places.map((p) => ({ ...p, categories: p.categories.map((c) => `their-${c}`) })) };
    renamed.categories.push({ id: 'their-intl', name: 'International' });
    renamed.layout.places[0] = { ...renamed.layout.places[0], categories: ['their-intl'] };
    const result = applyStoreShare(renamed, fresh());
    const added = result.layouts.find((l) => l.id === result.layoutId)!;
    expect(added.places.find((p) => p.id === 'dairy')!.categories).toEqual(['dairy_eggs', 'cheese']);
    const intl = result.categories.find((c) => c.name === 'International')!;
    expect(added.places[0].categories).toEqual([intl.id]);
  });

  it('keeps the sender’s store id when it’s free, so updates are recognised later', () => {
    const theirs = { ...share, layout: { ...share.layout, id: 'their-store', name: 'Corner Co-op' } };
    const result = applyStoreShare(theirs, fresh());
    expect(result.layoutId).toBe('their-store');
    expect(result.layouts.find((l) => l.id === 'their-store')!.name).toBe('Corner Co-op');
  });

  it('can update an existing store in place', () => {
    const mine = { ...fresh(), products: defaultProducts.map((p) => (p.name === 'Eggs' ? { ...p, locations: { demo: 'a1' } } : p)) };
    const result = applyStoreShare(share, mine, 'demo');
    expect(result.layouts).toHaveLength(1);
    expect(result.layoutId).toBe('demo');
    expect(result.products.find((p) => p.name === 'Milk')!.locations?.demo).toBe('a3');
    // Our old location for eggs is replaced by the shared store's (none → category).
    expect(result.products.find((p) => p.name === 'Eggs')!.locations?.demo).toBeUndefined();
  });
});

describe('sharing a list and a store together', () => {
  it('adds the store then the list items', () => {
    const catalog = new Catalog(
      defaultProducts.map((p) => (p.name === 'Milk' ? { ...p, locations: { demo: 'a3' } } : p)),
      defaultCategories,
    );
    const share = buildBothShare(
      [{ id: '1', name: 'Milk', done: false }, { id: '2', name: 'Apples', done: false }],
      demoLayout,
      catalog,
    );
    const result = applyBothShare(share, fresh());
    expect(result.layouts.find((l) => l.id === result.layoutId)!.name).toBe('Sample store (shared)');
    expect(result.products.find((p) => p.name === 'Milk')!.locations?.[result.layoutId]).toBe('a3');
    expect(result.added).toBe(2);
    expect(result.items.map((i) => i.name).sort()).toEqual(['Apples', 'Milk']);
  });
});

describe('importing names with no category', () => {
  it('sorts new items by their wording', async () => {
    const { addToMasterList } = await import('./share');
    const { defaultCategories, defaultProducts } = await import('./categories');
    const data = { items: [], products: [...defaultProducts], categories: [...defaultCategories], layouts: [] };
    const r = addToMasterList(['Mini cucumbers', 'Can of tomatoes', 'Flux capacitor'], data);
    const cat = (n: string) => r.products.find((p) => p.name === n)?.categoryId;
    expect(cat('Mini cucumbers')).toBe('produce_vegetables');
    expect(cat('Can of tomatoes')).toBe('canned_tomatoes');
    expect(cat('Flux capacitor')).toBeUndefined();
  });
});
