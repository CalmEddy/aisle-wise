/** How the shopping list is ordered. */
export type ListSort = 'nearest' | 'category' | 'alpha';

/** How the Grocery Items catalog is ordered (no nearest — items have no shopper position). */
export type ItemsSort = 'category' | 'alpha';

/** How Setup → Lists orders a list being edited (no nearest — not shopping). */
export type ListsEditSort = 'category' | 'alpha' | 'entry' | 'walk';

/** Which screen the menu is acting on. */
export type MenuPlace = 'shop' | 'lists' | 'items' | 'stores';

/** Bars and titles the menu can show or hide, remembered per screen. */
export interface ScreenChrome {
  /** The store name in the header. */
  storeName?: boolean;
  /** The list name in the header (or the list picker on Lists). */
  listName?: boolean;
  /** The search / add box. */
  search?: boolean;
  /** The Buy again block under search. */
  buyAgain?: boolean;
  /** The on-screen sort control. Sort in the menu still works when this is off. */
  sortBar?: boolean;
}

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
  /** What each screen shows. Missing keys stay on, matching the screen before the menu. */
  chrome?: Partial<Record<MenuPlace, ScreenChrome>>;
}

export const defaultDisplay: Display = { mapColors: true, mapIcons: true, listColors: true, listIcons: true, buildMode: false };

export type MapView = 'strip' | 'full' | 'off';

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

const SCREEN_ON: Required<ScreenChrome> = {
  storeName: true,
  listName: true,
  search: true,
  buyAgain: true,
  sortBar: true,
};

/** What this screen is showing. Unset choices stay on, so the menu starts from today's layout. */
export function screenChrome(d: Pick<Display, 'chrome'>, place: MenuPlace): Required<ScreenChrome> {
  const c = d.chrome?.[place];
  return {
    storeName: c?.storeName ?? SCREEN_ON.storeName,
    listName: c?.listName ?? SCREEN_ON.listName,
    search: c?.search ?? SCREEN_ON.search,
    buyAgain: c?.buyAgain ?? SCREEN_ON.buyAgain,
    sortBar: c?.sortBar ?? SCREEN_ON.sortBar,
  };
}

/** How to colour and label category sections on the map. Leave a function out to hide that. */
export interface SectionLook {
  colorOf?: (categoryId: string) => string | undefined;
  iconOf?: (categoryId: string) => string | undefined;
}
