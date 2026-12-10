import type { MenuPlace } from '../display';

/**
 * Which menu rows apply on this screen. A row that is off stays visible and
 * grey ("Not on this screen") instead of disappearing.
 *
 * The map editor is the store editor: list, sort, and list sharing do not apply there.
 */
export interface MenuFlags {
  /** Switch, create, or rename a list. */
  list: boolean;
  /** Rename, delete, and import — the list being edited, not the trip. */
  listTools: boolean;
  /** Other lists included on this shop trip. */
  tripLists: boolean;
  editMap: boolean;
  /** Show or hide the shop map. */
  map: boolean;
  storeName: boolean;
  listName: boolean;
  search: boolean;
  buyAgain: boolean;
  sortBar: boolean;
  /** Category, quantity, price, place, colors, icons on shop rows. */
  rows: boolean;
  /** Category icon on the Lists screen. */
  listIcons: boolean;
  sort: boolean;
  shareList: boolean;
  shareMap: boolean;
  /** Add to the list, select, manage categories. */
  items: boolean;
  /** Forget saved places for this trip. Shop only; not shown elsewhere. */
  forget: boolean;
}

export type MenuSection = 'store' | 'list' | 'view' | 'sort' | 'share' | 'items';

export const NOT_HERE = 'Not on this screen';

/** What the menu may do on this screen. `editingMap` is the hand-drawn store editor. */
export function menuFlags(place: MenuPlace, editingMap: boolean): MenuFlags {
  const editor = editingMap;
  const shop = place === 'shop' && !editor;
  const lists = place === 'lists' && !editor;
  const items = place === 'items' && !editor;
  return {
    list: shop || lists || items,
    listTools: lists,
    tripLists: shop,
    editMap: place === 'shop' || place === 'stores' || editor,
    map: shop,
    storeName: (place === 'shop' || place === 'stores') && !editor,
    listName: (shop || lists) && !editor,
    search: (shop || lists || items) && !editor,
    buyAgain: (shop || lists) && !editor,
    sortBar: (shop || lists || items) && !editor,
    rows: shop,
    listIcons: lists,
    sort: (shop || lists || items) && !editor,
    shareList: shop || lists,
    shareMap: place === 'stores' || editor,
    items,
    forget: shop,
  };
}

/** A whole section opens only when something inside it applies. Store always does. */
export function sectionOn(flags: MenuFlags, section: MenuSection): boolean {
  switch (section) {
    case 'store': return true;
    case 'list': return flags.list;
    case 'view': return flags.map || flags.storeName || flags.listName || flags.search || flags.buyAgain || flags.sortBar || flags.rows || flags.listIcons;
    case 'sort': return flags.sort;
    case 'share': return flags.shareList || flags.shareMap;
    case 'items': return flags.items;
  }
}
