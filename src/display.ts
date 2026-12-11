/** How the shopping list is ordered. */
export type ListSort = 'nearest' | 'category' | 'alpha';

/** How the Grocery Items catalog is ordered (no nearest — items have no shopper position). */
export type ItemsSort = 'category' | 'alpha';

/** How Setup → Lists orders a list being edited (no nearest — not shopping). */
export type ListsEditSort = 'category' | 'alpha' | 'entry' | 'walk';

/** Per-phone display choices. */
export interface Display {
  mapColors: boolean;
  mapIcons: boolean;
  listColors: boolean;
  /** Category icon next to each item in the list. */
  listIcons?: boolean;
  /**
   * Legacy: grouped-by-shelf vs flat nearest. Prefer `listSort`; kept so older
   * saved phones still load. Both legacy values now resolve to nearest.
   */
  groupList?: boolean;
  /**
   * How to order the shopping list (nearest / category / A–Z).
   * Legacy saved value `"route"` is treated as nearest.
   */
  listSort?: ListSort | 'route';
  /** How to order the Grocery Items catalog (category / A–Z). Default category. */
  itemsSort?: ItemsSort;
  /** How to order Setup → Lists while editing (category / A–Z / entry order). Default entry. */
  listsEditSort?: ListsEditSort;
  /** The store whose walking order the Lists screen sorts by (the one being shopped, if not set). */
  listsWalkStore?: string;
  /** Show items' categories and subcategories in the shopping list (beside where it is). */
  listCategories?: boolean;
  /** Group shopping-list rows under category headings. */
  listGroupByCategory?: boolean;
  /**
   * Group Grocery Items under category headings. Defaults on (catalog has always
   * been sectioned); once set, shares the preference with the Shop list toggle
   * via the same control language.
   */
  itemsGroupByCategory?: boolean;
  /** Show the −/＋ quantity stepper on shopping rows (default on). */
  listQty?: boolean;
  /**
   * Show prices on shopping / on-list rows (default off).
   * When on, displayed amounts are line totals (unit price × quantity).
   */
  listPrice?: boolean;
  /** Show where-it-is under each item name (aisle / place line; default on). */
  listLocation?: boolean;
  /** Panels the VIEW menu can hide. Each is shown unless set to false. */
  viewStore?: boolean;
  viewListName?: boolean;
  viewSearch?: boolean;
  viewBuyAgain?: boolean;
  viewSortBar?: boolean;
  /** The “1 of 4” cart counter in the Shop header. */
  viewProgress?: boolean;
  /** Subcategory headings under category headings (category-sorted views). */
  viewSubcategories?: boolean;
  /** Items tab: tapping an item name also puts it on the list. */
  itemsAlsoList?: boolean;
  /** Each tab's own View choices (the keys in `PER_TAB_KEYS`), layered over the ones above. */
  tabView?: Partial<Record<'shop' | 'lists' | 'items' | 'stores', Partial<Display>>>;
  /** Build the store map from where you pick things up. */
  buildMode: boolean;
  /** In build mode, what picking up on open floor makes. */
  buildArea?: boolean;
  /** New shelves come in back-to-back pairs. */
  buildDouble?: boolean;
  /** Walkway width (squares) between shelves in a shelf block. */
  blockLane?: number;
  /** The Shop map on a phone: a strip around you and the next stop (default), the whole map, or hidden. */
  mapView?: MapView;
  /** Older saved flag for the whole map; `mapView` wins when set. */
  mapFull?: boolean;
  /** Older saves remembered a “more tools” toggle. The tool menu shows every tool, so this is no longer written. */
  buildMoreTools?: boolean;
  /** Stores where the app doesn't ask "Where was it?" at check-off. */
  noAskStores?: string[];
  /** Stores where "Where was it?" waits for checkout (one list) instead of asking at each check-off. */
  askAtCheckout?: string[];
  /** The aisle brush's sides and walkway width. */
  brush?: { left: 'shelf' | 'wall' | 'gap'; right: 'shelf' | 'wall' | 'gap'; width: number; leftCategory?: string; rightCategory?: string; aisleLabel?: string };
}

export const defaultDisplay: Display = { mapColors: true, mapIcons: true, listColors: true, listIcons: true, buildMode: false };

/** View choices each tab remembers for itself. */
export const PER_TAB_KEYS = [
  'viewStore', 'viewListName', 'viewSearch', 'viewBuyAgain', 'viewSortBar', 'viewProgress', 'viewSubcategories',
  'listCategories', 'listQty', 'listPrice', 'listLocation', 'listGroupByCategory', 'listColors', 'listIcons',
  'mapColors', 'mapIcons', 'mapView', 'itemsAlsoList',
] as const satisfies readonly (keyof Display)[];

/** The display as one tab sees it: the shared choices with that tab's own View choices on top. */
export function displayFor(d: Display, tab: 'shop' | 'lists' | 'items' | 'stores'): Display {
  const own = d.tabView?.[tab];
  return own ? { ...d, ...own } : d;
}

/** Applies a change made on one tab: View choices that changed go to that tab only; the rest are shared. */
export function applyOnTab(prev: Display, tab: 'shop' | 'lists' | 'items' | 'stores', next: Display): Display {
  const cur = displayFor(prev, tab);
  const own: Record<string, unknown> = { ...(prev.tabView?.[tab] ?? {}) };
  const top: Record<string, unknown> = { ...next };
  for (const k of PER_TAB_KEYS) {
    if (next[k] !== cur[k]) own[k] = next[k];
    if (prev[k] === undefined) delete top[k]; else top[k] = prev[k];
  }
  return { ...(top as unknown as Display), tabView: { ...prev.tabView, [tab]: own as Partial<Display> } };
}

export type MapView = 'strip' | 'full' | 'off';

/** The panels the VIEW menu toggles. */
export type ViewPanel = 'viewStore' | 'viewListName' | 'viewSearch' | 'viewBuyAgain' | 'viewSortBar' | 'viewProgress' | 'viewSubcategories';

/** Whether a panel is shown (all are, until switched off). */
export function panelShown(d: Pick<Display, ViewPanel>, k: ViewPanel): boolean {
  return d[k] !== false;
}

/** Resolve the Shop map setting (older saves only have `mapFull`). */
export function resolveMapView(d: Pick<Display, 'mapView' | 'mapFull'>): MapView {
  // The map is on (the whole map, as large as fits) or off; an older saved 'strip' counts as on.
  return d.mapView === 'off' ? 'off' : 'full';
}

/** Resolve the list order from new `listSort` or the older `groupList` flag. */
export function resolveListSort(d: Pick<Display, 'listSort' | 'groupList'>): ListSort {
  const raw = d.listSort;
  // "route" was removed (same results as nearest); map it and legacy groupList to nearest.
  if (raw === 'route' || raw === undefined) return 'nearest';
  return raw;
}

/** Resolve Grocery Items catalog order (default: by category). */
export function resolveItemsSort(d: Pick<Display, 'itemsSort'>): ItemsSort {
  return d.itemsSort === 'alpha' ? 'alpha' : 'category';
}

/** Resolve Setup → Lists edit order (default: order of entry). */
export function resolveListsEditSort(d: Pick<Display, 'listsEditSort'>): ListsEditSort {
  if (d.listsEditSort === 'category' || d.listsEditSort === 'alpha' || d.listsEditSort === 'walk') return d.listsEditSort;
  return 'entry';
}

/** Whether the Items catalog shows category section headings (default on). */
export function resolveItemsGroupByCategory(d: Pick<Display, 'itemsGroupByCategory'>): boolean {
  return d.itemsGroupByCategory ?? true;
}

/** How to colour and label category sections on the map. Leave a function out to hide that. */
export interface SectionLook {
  colorOf?: (categoryId: string) => string | undefined;
  iconOf?: (categoryId: string) => string | undefined;
}
