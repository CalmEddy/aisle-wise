import { describe, expect, it } from 'vitest';
import { menuFlags, sectionOn } from './appMenu';

describe('menuFlags', () => {
  it('keeps list tools off the store editor', () => {
    const shop = menuFlags('shop', false);
    expect(shop.list).toBe(true);
    expect(shop.listName).toBe(true);
    expect(shop.map).toBe(true);
    expect(shop.sort).toBe(true);
    expect(shop.shareList).toBe(true);
    expect(shop.shareMap).toBe(false);
    expect(shop.items).toBe(false);
    expect(sectionOn(shop, 'items')).toBe(false);

    const editor = menuFlags('stores', true);
    expect(editor.list).toBe(false);
    expect(editor.listName).toBe(false);
    expect(editor.sort).toBe(false);
    expect(editor.search).toBe(false);
    expect(editor.shareList).toBe(false);
    expect(editor.shareMap).toBe(true);
    expect(editor.editMap).toBe(true);
    expect(sectionOn(editor, 'list')).toBe(false);
    expect(sectionOn(editor, 'sort')).toBe(false);
    expect(sectionOn(editor, 'view')).toBe(false);
    expect(sectionOn(editor, 'store')).toBe(true);
  });

  it('matches each screen', () => {
    const lists = menuFlags('lists', false);
    expect(lists.listTools).toBe(true);
    expect(lists.tripLists).toBe(false);
    expect(lists.map).toBe(false);
    expect(lists.editMap).toBe(false);
    expect(lists.shareList).toBe(true);
    expect(lists.sort).toBe(true);

    const items = menuFlags('items', false);
    expect(items.items).toBe(true);
    expect(items.list).toBe(true);
    expect(items.listName).toBe(false);
    expect(items.shareList).toBe(false);
    expect(items.shareMap).toBe(false);
    expect(sectionOn(items, 'share')).toBe(false);
    expect(items.search).toBe(true);
    expect(items.sort).toBe(true);

    const stores = menuFlags('stores', false);
    expect(stores.list).toBe(false);
    expect(stores.storeName).toBe(true);
    expect(stores.shareMap).toBe(true);
    expect(stores.editMap).toBe(true);
    expect(stores.map).toBe(false);
    expect(sectionOn(stores, 'view')).toBe(true);
  });
});
