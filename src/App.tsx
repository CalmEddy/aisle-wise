import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ItemsView } from './components/ItemsView';
import { HouseholdRow, HouseholdSheet } from './components/HouseholdSheet';
import { ListShareSheet } from './components/ListShareSheet';
import { ImportSheet, ShareSheet } from './components/ShareSheets';
import { ShoppingView } from './components/ShoppingView';
import { IntroSheet } from './components/IntroSheet';
import { ChecklistCard, TourCard } from './components/TourCard';
import { HelpButton, HelpSheet } from './components/HelpSheet';
import { advance, endTour, initialTour, isFirstVisit, LISTS_STEPS, nextStep, showSharing, startTour, type TourState, type TourTrack } from './core/tour';
import { ListsManageView } from './components/ListsManageView';
import { StoreSheet } from './components/StoreSheet';
import { useDismiss } from './components/Dismiss';
import { DisplayToggles, MapViewToggle } from './components/DisplayToggles';
import { AppMenu } from './components/AppMenu';
import { Icon } from './components/Icon';
import { storeHere } from './core/stores';
import { Catalog, normalize } from './core/catalog';
import { homeItems, settleShelves } from './core/shelf';
import { reloadForUpdate } from './sync/version';
import { categoryLook, defaultCategories, defaultProducts } from './core/categories';
import { hasOldCategories, migrateCategories } from './core/recategorize';
import { guessCategory } from './core/guess';
import { withHoldings } from './core/holdings';
import { moveOnto, swapAlong } from './core/swap';
import { endKey, extended, extensionsDue, withReach, type Extension } from './core/extend';
import { buildHere, hereOptions, type HereOption } from './core/here';
import { storeFromTemplate, storeModel, type FromTemplateOpts } from './core/templates';
import { defaultDisplay, screenChrome, type Display, type MenuPlace, type SectionLook } from './display';
import { demoLayout } from './core/demoLayout';
import { Floor } from './core/floor';
import { hasOldAisles, migrateToShelves } from './core/migrate';
import { areaGeometryFits, areaHere, moveHere, nextLabel, pickUp, rekeyResized, smallAreaAt, step, turnPair, turnShelf, type BuildAction, type BuildChoice, type Direction, type ExtendCandidate, type SideOption } from './core/build';
import { DEFAULT_BRUSH, paintStep, type Brush } from './core/brush';
import { addAisle, clipAisles, numberWalkways, syncAisles, removeAisle, renameAisle, selectionIn, deleteAisles, moveAisles, moveShelf, placeAisleEnd, placeShelfEnds, translatePieces, turnAisles, type RunEnd } from './core/aisles';
import { addPurchases, purchasesFromCart, type Purchase } from './core/purchases';
import { recordPick, startTrip, TRIP_GAP, unrecordPick, type Trip } from './core/trips';
import { parseAmount } from './core/items';
import { clearStorePrice, listTotals, pricedHere, setStorePrice } from './core/prices';
import { cutAisles, cutUnder, renumberAisles, type CutNumbers } from './core/cut';
import { planOpenArea } from './core/openArea';
import { parseLabel, type LabelStyle } from './core/labels';
import { doorQuestion } from './core/door';
import { changedParts, modelKey, newlyEdited, regenerate } from './core/generate';
import { aisleNumber, DEPTS } from './core/clues';
import { DEFAULT_TEMPLATE_ID } from './data/storeTemplates';
import { learnArrangement, relevant, unplacedBack, type LayoutQuestion } from './core/learn';
import { productFor, resolveSpot } from './core/locate';
import {
  addToMasterList, applyBothShare, applyListShare, applyStoreShare, decodeShare, shareFromHash, type Share, type SharedItem,
} from './core/share';
import type { Clue, GeoPoint, ItemUnit, Rect, SectionShape, ShelfReach } from './core/types';
import { MAIN_LIST, type AisleLabel, type Area, type Category, type ListItem, type Orientation, type Place, type Point, type Product, type Shelf, type ShoppingList, type StoreLayout } from './core/types';
import {
  clearCart, cleanShopWith, combineLists, copyItem, defaultLists,
  itemsOn, listOf, moveItem, removeList, sameThing, setTripItemDone, shopTrip,
  updateList,
  setListShared,
} from './core/lists';
import { boundsOf, clearFor } from './core/expand';
import type { PlusBlock } from './core/plus';
import { clampPlace, footprint, parseExactKey } from './core/geometry';
import { groupPlaces, pruneGroups, ungroupPlaces } from './core/groups';
import { renumberSelection } from './core/renumber';
import { useHousehold } from './sync/useHousehold';
import { usePersistentState } from './usePersistentState';

type View = 'list' | 'setup';
type SetupTab = 'lists' | 'items' | 'stores';

export interface QuickAddResult {
  snapshot: Snapshot;
  added: {
    productId: string;
    name: string;
    isNew: boolean;
    /** Spot key saved as the item's location in this store by this add. */
    savedAt?: string;
    alreadyOnList: boolean;
    /** The item was put in the cart away from its saved location: ask before moving it. */
    conflict?: { savedKey: string; hereKey: string };
    /** The list entry it's on (new or already there). */
    itemId?: string;
  }[];
}

const newId = () => Math.random().toString(36).slice(2, 10);
/** Latest trips, read by the map rebuild. That effect is declared above the trips state, and moving either hook would change hook order. */
const tripsNow: { current: Trip[] } = { current: [] };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What to put back for Undo. */
export interface Snapshot {
  items: ListItem[];
  products: Product[];
  layouts?: StoreLayout[];
  /** When set, undo restores every list's items (not just the current list). */
  allItems?: ListItem[];
  lists?: ShoppingList[];
  activeList?: string;
  /** Purchase history, for undoing a cleared cart. */
  purchases?: Purchase[];
  /** When set, undo puts the categories back too (a category made while filing an item). */
  categories?: Category[];
}

/** What happened when something was picked up in build mode. */
export type BuildOutcome =
  | { kind: 'built'; action: BuildAction; placeId: string; label: string; itemName: string; snapshot: Snapshot; /** A new shelf copied this neighbour. */ matched?: string; /** Its back-to-back partner (double shelves). */ pairId?: string }
  | { kind: 'conflict'; productId: string; itemName: string; savedKey: string; snapshot: Snapshot }
  | { kind: 'choose'; productId: string; itemName: string; at: Point; options: ExtendCandidate[]; snapshot: Snapshot }
  | { kind: 'chooseSide'; productId: string; itemName: string; at: Point; options: SideOption[]; snapshot: Snapshot }
  | { kind: 'blocked'; itemName: string; snapshot: Snapshot };

export default function App() {
  // A first visit (nothing saved yet) gets the welcome and the tour; read before anything is saved.
  const [firstVisit] = useState(() => { try { return isFirstVisit((k) => !!localStorage.getItem(k)); } catch { return false; } });
  const [tour, setTour] = usePersistentState<TourState>('aw.tour', initialTour(firstVisit));
  const [layouts, setLayouts] = usePersistentState<StoreLayout[]>('aw.layouts', [demoLayout]);
  const [activeId, setActiveId] = usePersistentState('aw.activeLayout', demoLayout.id);
  const [savedView, setView] = usePersistentState<View | 'layout' | 'items'>('aw.view', 'list');
  // Old tabs: "layout" → Shop; "items" → Setup → Items & Categories.
  const view: View = savedView === 'layout' || savedView === 'items' ? (savedView === 'items' ? 'setup' : 'list') : savedView;
  const [setupTab, setSetupTab] = usePersistentState<SetupTab>('aw.setupTab', 'lists');
  // Every list's items; the app works on the list being shopped (`items`).
  const [allItems, setAllItems] = usePersistentState<ListItem[]>('aw.items', []);
  /** What was bought on past trips (written when the cart is cleared), synced with the household. */
  const [purchases, setPurchases] = usePersistentState<Purchase[]>('aw.purchases', []);
  const [savedLists, setLists] = usePersistentState<ShoppingList[]>('aw.lists', defaultLists);
  // The main list always exists (items from before there were several lists are on it).
  const lists = useMemo(
    () => (savedLists.some((l) => l.id === MAIN_LIST) ? savedLists : [...defaultLists, ...savedLists]),
    [savedLists],
  );
  const [savedListId, setActiveListId] = usePersistentState('aw.activeList', MAIN_LIST);
  const listId = lists.some((l) => l.id === savedListId) ? savedListId : MAIN_LIST;
  /** Other lists also being shopped this trip (view overlay; not synced). */
  const [shopWithRaw, setShopWith] = usePersistentState<string[]>('aw.shopWith', []);
  const shopWith = useMemo(() => cleanShopWith(shopWithRaw, listId, lists), [shopWithRaw, listId, lists]);
  useEffect(() => {
    if (shopWith.length === shopWithRaw.length && shopWith.every((id, i) => id === shopWithRaw[i])) return;
    setShopWith(() => shopWith);
  }, [shopWith, shopWithRaw, setShopWith]);
  /** Active list only (Items tab, share, add-to-list). */
  const items = useMemo(() => itemsOn(allItems, listId), [allItems, listId]);
  /** Changes the current list's items (other lists are left alone). */
  const setItems = useCallback(
    (fn: (prev: ListItem[]) => ListItem[]) => setAllItems((all) => updateList(all, listId, fn)),
    [listId, setAllItems],
  );
  const [products, setProducts] = usePersistentState<Product[]>('aw.products', defaultProducts);
  const [categories, setCategories] = usePersistentState<Category[]>('aw.categories', defaultCategories);
  const [display, setDisplay] = usePersistentState<Display>('aw.display', defaultDisplay);
  const [pos, setPos] = usePersistentState<{ layoutId: string; point: Point } | null>('aw.position.v2', null);
  /** Shop header: list options (row fields + more lists on this trip). */
  const [listOptsOpen, setListOptsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /** The list open on the Lists screen. Independent of the trip list. */
  const [listsEditId, setListsEditId] = useState(listId);
  const [importOpen, setImportOpen] = useState(false);
  const [alsoOnList, setAlsoOnList] = useState(false);
  const [itemsSelecting, setItemsSelecting] = useState(false);
  const [itemsManaging, setItemsManaging] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  useEffect(() => {
    if (savedView === 'layout') {
      setView('setup');
      setSetupTab('stores');
      setDisplay((d) => ({ ...d, buildMode: true }));
    } else if (savedView === 'items') {
      setView('setup');
      setSetupTab('items');
    }
  }, [savedView, setView, setSetupTab, setDisplay]);

  // Setup → Stores hosts map editing; leave build mode when leaving that subsection.
  useEffect(() => {
    if (view === 'setup' && setupTab === 'stores') return;
    if (!display.buildMode) return;
    setDisplay((d) => (d.buildMode ? { ...d, buildMode: false } : d));
  }, [view, setupTab, display.buildMode, setDisplay]);

  useMoveOldLocationsIntoProducts(setProducts);

  // Stores saved (or synced from an older phone) with aisles: turn each aisle into two shelves.
  useEffect(() => {
    if (!hasOldAisles(layouts)) return;
    const r = migrateToShelves(layouts, products);
    setLayouts(() => r.layouts);
    setProducts(() => r.products);
  }, [layouts, products, setLayouts, setProducts]);

  // Aisles saved before they knew their shelves (or synced from a phone that doesn't): tie each to the shelves beside it,
  // so a shelf moved later takes its walkway and name along.
  useEffect(() => {
    if (layouts.every((l) => syncAisles(l) === l)) return;
    setLayouts((prev) => prev.map((l) => syncAisles(l)));
  }, [layouts, setLayouts]);

  // Saved (or synced from a phone that hasn't updated) with the first 26 categories: move to the grocery taxonomy.
  useEffect(() => {
    if (!hasOldCategories(categories)) return;
    const r = migrateCategories({ products, categories, layouts });
    setProducts(() => r.products);
    setCategories(() => r.categories);
    setLayouts(() => r.layouts);
  }, [categories, products, layouts, setProducts, setCategories, setLayouts]);

  // Live sharing with a household (Supabase). Off unless configured and joined.
  const syncData = useMemo(() => ({ items: allItems, lists, products, categories, layouts, purchases }), [allItems, lists, products, categories, layouts, purchases]);
  const household = useHousehold(syncData, (d) => {
    setAllItems(() => d.items);
    setLists(() => d.lists);
    setProducts(() => d.products);
    setCategories(() => d.categories);
    setLayouts(() => (d.layouts.length ? d.layouts : [demoLayout]));
    setPurchases(() => d.purchases);
  });
  const [householdOpen, setHouseholdOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  // The intro: on the very first visit (nothing saved yet), and from ⓘ.
  const [introOpen, setIntroOpen] = useState(() => {
    try {
      return !localStorage.getItem('aw.welcomed') && !['aw.items', 'aw.products', 'aw.layouts'].some((k) => localStorage.getItem(k));
    } catch {
      return false;
    }
  });
  const closeIntro = () => {
    setIntroOpen(false);
    try { localStorage.setItem('aw.welcomed', '1'); } catch { /* private mode: it'll show again, that's fine */ }
  };
  const [joinCode, setJoinCode] = useState<string>();
  // Arriving from a password-reset (or expired) email link opens the household sheet.
  useEffect(() => {
    if (household.recovering || household.linkProblem) setHouseholdOpen(true);
  }, [household.recovering, household.linkProblem]);

  // Sharing: chooser defaults (list/map), and anything that arrived in a link.
  const [sending, setSending] = useState<{ list: boolean; map: boolean; listId?: string } | null>(null);
  /** The list whose sharing sheet is open. */
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<Share | 'error' | null>(null);
  const [notice, setNotice] = useState('');
  /** A store just deleted, so Undo can bring it back (the Stores screen remounts when the store changes, so this lives here). */
  const [deletedStore, setDeletedStore] = useState<{ id: string; name: string; snapshot: Snapshot }>();
  const [confirmClearWhere, setConfirmClearWhere] = useState(false);
  useEffect(() => { if (!listOptsOpen) setConfirmClearWhere(false); }, [listOptsOpen]);
  useDismiss(() => setListOptsOpen(false), listOptsOpen);
  useEffect(() => {
    const check = () => {
      const join = /^#join=([A-Za-z0-9]+)$/.exec(location.hash)?.[1];
      if (join) {
        history.replaceState(null, '', location.pathname + location.search);
        setJoinCode(join.toUpperCase());
        setHouseholdOpen(true);
        return;
      }
      const text = shareFromHash(location.hash);
      if (!text) return;
      history.replaceState(null, '', location.pathname + location.search);
      decodeShare(text).then(setIncoming, () => setIncoming('error'));
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
  }, []);
  useEffect(() => {
    if (!deletedStore) return;
    const t = setTimeout(() => setDeletedStore(undefined), 9000);
    return () => clearTimeout(t);
  }, [deletedStore]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const layout = layouts.find((l) => l.id === activeId) ?? layouts[0] ?? demoLayout;
  const floor = useMemo(() => new Floor(layout), [layout]);
  const catalog = useMemo(() => new Catalog(products, categories), [products, categories]);

  // Shelves keep their items when sections change: sections made by putting an item there go when the last item does, items
  // go to the section for their kind, and a shelf with no sections takes its items' kinds (see core/shelf.ts). Items on a list
  // that have no place yet go on the section for their kind.
  useEffect(() => {
    let nextProducts: readonly Product[] = products;
    const onLists = new Set(allItems.filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[]);
    const nextLayouts = layouts.map((l) => {
      const r = settleShelves(l, nextProducts, catalog.parentFn);
      nextProducts = homeItems(r.layout, r.products, onLists, catalog.parentFn);
      return r.layout === l ? l : keepEdits(l, r.layout);
    });
    const layoutsChanged = nextLayouts.some((l, i) => l !== layouts[i]);
    const moved = nextProducts !== products;
    if (!layoutsChanged && !moved) return;
    if (layoutsChanged) setLayouts(() => nextLayouts);
    if (moved) setProducts(() => nextProducts as Product[]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layouts, products, catalog, allItems]);
  /** A new master-list item for something typed, with its likeliest category ("Cheerios" → Cereal). */
  const newProduct = (name: string, within: Catalog = catalog): Product => {
    const guess = guessCategory(name, within);
    return { id: `p-${newId()}`, name: capitalize(name.trim()), ...(guess && { categoryId: guess.categoryId }) };
  };
  // Each category's colour and icon, and how the map should show them.
  const looks = useMemo(() => new Map(categories.map((c, i) => [c.id, categoryLook(c, i)])), [categories]);
  const mapLook: SectionLook = useMemo(() => ({
    colorOf: display.mapColors ? (id: string) => looks.get(id)?.color : undefined,
    iconOf: display.mapIcons ? (id: string) => looks.get(id)?.icon : undefined,
  }), [looks, display.mapColors, display.mapIcons]);
  const position = pos?.layoutId === layout.id ? pos.point : layout.entrance;
  const onList = useMemo(
    () => new Set(items.filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[]),
    [items, catalog],
  );

  /** Remembers where an item is in the current store, adding it to the master list if it's new. */
  function setLocation(item: ListItem, spotKey: string) {
    const product = productFor(item, catalog);
    if (product) {
      setProducts((prev) => prev.map((p) => (p.id === product.id
        ? { ...p, locations: { ...p.locations, [layout.id]: spotKey }, notAt: p.notAt?.filter((id) => id !== layout.id) }
        : p)));
      return;
    }
    const created: Product = { ...newProduct(item.name), locations: { [layout.id]: spotKey } };
    setProducts((prev) => [...prev, created]);
    setAllItems((all) => all.map((i) => (i.id === item.id ? { ...i, productId: created.id } : i)));
  }

  /**
   * Adds items while shopping. `mode: 'cart'` means the shopper is holding
   * it, so it's checked off and its location here is saved. New items join
   * the master list at `hereKey` (where the shopper is standing).
   */
  function quickAdd(names: string[], mode: 'list' | 'cart', hereKey?: string): QuickAddResult {
    const snapshot = { items, products };
    let nextProducts = products;
    let nextItems = items;
    const results: QuickAddResult['added'] = [];

    for (const raw of names) {
      const amount = parseAmount(raw);
      const name = amount.name;
      if (!name) continue;
      const extra = { ...(amount.qty && { qty: amount.qty }), ...(amount.note && { note: amount.note }) };
      let product = new Catalog(nextProducts, categories).exact(name);
      let saved: string | undefined;
      let conflict: QuickAddResult['added'][number]['conflict'];

      if (!product) {
        product = { ...newProduct(name, new Catalog(nextProducts, categories)), ...(hereKey && { locations: { [layout.id]: hereKey } }) };
        nextProducts = [...nextProducts, product];
        saved = hereKey;
      } else if (mode === 'cart' && hereKey) {
        // You're holding it, so it's sold here. Save where you are only if it had no saved
        // location in this store; if it's saved somewhere else, ask before moving it.
        const savedKey = product.locations?.[layout.id];
        const savedSpot = savedKey ? resolveSpot(savedKey, layout, catalog) : undefined;
        const soldHere = !product.notAt?.includes(layout.id);
        if (!savedSpot || !soldHere) {
          const updated: Product = {
            ...product,
            locations: savedSpot ? product.locations : { ...product.locations, [layout.id]: hereKey },
            notAt: product.notAt?.filter((id) => id !== layout.id),
          };
          nextProducts = nextProducts.map((p) => (p.id === updated.id ? updated : p));
          if (!savedSpot) saved = hereKey;
          product = updated;
        }
        if (savedSpot && savedKey && savedSpot.placeId !== hereKey.split(':')[0]) {
          conflict = { savedKey, hereKey };
        }
      }

      const pid = product.id;
      const waiting = nextItems.find((i) => !i.done && (i.productId === pid || productFor(i, catalog)?.id === pid));
      let itemId = waiting?.id;
      if (waiting && mode === 'cart') {
        nextItems = nextItems.map((i) => (i.id === waiting.id ? { ...i, ...extra, done: true, productId: pid } : i));
      } else if (waiting) {
        // Already on the list: a new amount or note replaces the old one.
        if (amount.qty || amount.note) nextItems = nextItems.map((i) => (i.id === waiting.id ? { ...i, ...extra } : i));
      } else {
        itemId = newId();
        // Found by another name it goes by ("Jam" for Jelly): the list shows what was typed.
        const shown = normalize(name) === normalize(product.name) ? product.name : capitalize(name.trim());
        nextItems = [...nextItems, { id: itemId, name: shown, done: mode === 'cart', productId: pid, ...extra }];
      }
      results.push({ productId: pid, name: product.name, isNew: !snapshot.products.some((p) => p.id === pid), savedAt: saved, alreadyOnList: !!waiting && mode === 'list', conflict, itemId });
    }

    setProducts(() => nextProducts);
    setItems(() => nextItems);
    return { snapshot, added: results };
  }

  function undo(snapshot: Snapshot) {
    setProducts(() => snapshot.products);
    if (snapshot.allItems) setAllItems(() => snapshot.allItems!);
    else setItems(() => snapshot.items);
    if (snapshot.layouts) setLayouts(() => snapshot.layouts!);
    if (snapshot.lists) setLists(() => snapshot.lists!);
    if (snapshot.purchases) setPurchases(() => snapshot.purchases!);
    if (snapshot.categories) setCategories(() => snapshot.categories!);
    if (snapshot.activeList !== undefined) setActiveListId(snapshot.activeList);
  }

  // ---- Build mode: grow the map from where things are picked up ----

  /** A shopper's change to a store. Generated parts they change are kept as they are from then on. */
  const keepEdits = (before: StoreLayout, after: StoreLayout): StoreLayout => {
    const edited = newlyEdited(before, after);
    let next = after;
    if (edited.length && after.gen) {
      // Where the map had them, so they move with it when it's rebuilt.
      const origin = { ...after.gen.origin };
      for (const id of edited) {
        const was = before.places.find((p) => p.id === id) ?? before.aisles?.find((a) => a.id === id);
        if (was && !origin[id]) origin[id] = { x: was.x, y: was.y };
      }
      next = { ...after, gen: { ...after.gen, locked: [...new Set([...after.gen.locked, ...edited])], origin } };
    }
    return next;
  };
  const replaceLayout = (next: StoreLayout) => setLayouts((prev) => prev.map((l) => (l.id === next.id ? keepEdits(l, syncAisles(next)) : l)));

  // ---- Map generated from aisle answers ----
  /** Per store: parts of the map just added or changed (outlined until the next trip). */
  const [mapChanges, setMapChanges] = usePersistentState<Record<string, string[]>>('aw.mapChanges', {});
  const seenChange = (id: string) => setMapChanges((prev) => ({ ...prev, [layout.id]: (prev[layout.id] ?? []).filter((x) => x !== id) }));
  /** The next rebuild came from check-off order, so it should not outline what moved. */
  const tripQuiet = useRef(false);
  // Rebuilt whenever the answers for this store change; a store with no map yet starts doing this with its first answer.
  useEffect(() => {
    const quiet = tripQuiet.current;
    tripQuiet.current = false;
    const hasAnswers = products.some((p) => p.clues?.[layout.id]);
    if (!layout.gen && !(hasAnswers && layout.places.length === 0)) return;
    const gen = layout.gen ?? { enabled: true, entrance: 'left' as const, locked: [] };
    if (!gen.enabled) return;
    const model = storeModel(layout, products, tripsNow.current, catalog);
    if (modelKey(model, { ...gen, labels: layout.labels }) === gen.key) return;
    // Outline what changed, until the next trip (or it's tapped in Edit map) – but not on a store's
    // first map, where everything is new and outlines would just cover it.
    const first = !layout.places.some((p) => p.id.startsWith('g-'));
    // Merge through prev so a concurrent setGen (door sure, extend, …) isn't stomped by a
    // regenerate scheduled from the same products/layout tick.
    let outlined: string[] = [];
    setLayouts((prev) => prev.map((l) => {
      if (l.id !== layout.id) return l;
      const live = l.gen ?? gen;
      if (!live.enabled) return l;
      const liveModel = storeModel(l, products, tripsNow.current, catalog);
      if (modelKey(liveModel, { ...live, labels: l.labels }) === live.key) return l;
      const after = regenerate({ ...l, gen: live }, liveModel);
      if (!first) outlined = changedParts(l, after);
      return after;
    }));
    if (outlined.length && !quiet) setMapChanges((m) => ({ ...m, [layout.id]: [...new Set([...(m[layout.id] ?? []), ...outlined])] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, layout, setLayouts]);

  /** Turns generating on or off, flips the entrance side, or lets edited parts be regenerated. */
  function setGen(patch: Partial<NonNullable<StoreLayout['gen']>>): Snapshot {
    const snapshot = snapshotNow();
    setLayouts((prev) => prev.map((l) => {
      if (l.id !== layout.id) return l;
      const gen = { enabled: true, entrance: 'left' as const, locked: [], ...l.gen, ...patch, key: undefined };
      return { ...l, gen };
    }));
    return snapshot;
  }

  /**
   * Picks up an item where the shopper is standing (checking it off, or into
   * the cart) and builds the map around it: puts it on the shelf beside them,
   * extends a shelf, or creates one. If the item is already saved somewhere
   * else in this store, nothing moves and the caller asks first.
   */
  function pickUpHere(name: string, itemId?: string): BuildOutcome {
    const snapshot: Snapshot = { items, products, layouts };
    const r = pickUp({ items, products, layout, catalog }, name, itemId, position, display.buildArea ? 'area' : 'shelf', !!display.buildDouble, brush.width);
    if (r.layout !== layout) replaceLayout(r.layout);
    setProducts(() => r.products);
    setItems(() => r.items);
    const o = r.outcome;
    if (o.kind === 'conflict') return { kind: 'conflict', productId: o.productId, itemName: o.itemName, savedKey: o.savedKey, snapshot };
    if (o.kind === 'blocked') return { kind: 'blocked', itemName: o.itemName, snapshot };
    if (o.kind === 'choose' || o.kind === 'chooseSide') return { ...o, snapshot };
    return { kind: 'built', action: o.action, placeId: o.placeId, label: o.label, itemName: o.itemName, snapshot, matched: o.matched, pairId: o.pairId };
  }

  /** "Move here" after a conflict: build at the current spot and move the item there. */
  function moveHereAndBuild(productId: string): BuildOutcome {
    const snapshot: Snapshot = { items, products, layouts };
    const r = moveHere({ products, layout, catalog }, productId, position, display.buildArea ? 'area' : 'shelf', !!display.buildDouble);
    const name = catalog.productById.get(productId)?.name ?? '';
    if (!r || r.plan.action === 'blocked') return { kind: 'blocked', itemName: name, snapshot };
    replaceLayout(r.layout);
    setProducts(() => r.products);
    return { kind: 'built', action: r.plan.action, placeId: r.plan.placeId!, label: r.plan.label, itemName: name, snapshot, matched: r.plan.matched, pairId: r.plan.pairId };
  }

  /** The shopper chose where an item picked up on open floor goes: extend a shelf, or a new shelf/area. */
  function placeChosen(productId: string, at: Point, choice: BuildChoice, snapshot: Snapshot): BuildOutcome {
    const r = moveHere({ products, layout, catalog }, productId, at, choice, !!display.buildDouble);
    const name = catalog.productById.get(productId)?.name ?? '';
    if (!r || r.plan.action === 'blocked') return { kind: 'blocked', itemName: name, snapshot };
    replaceLayout(r.layout);
    setProducts(() => r.products);
    return { kind: 'built', action: r.plan.action, placeId: r.plan.placeId!, label: r.plan.label, itemName: name, snapshot, matched: r.plan.matched, pairId: r.plan.pairId };
  }

  /**
   * Adds shelves (from "next shelf", a shelf block, or skipped-shelves).
   * Clears overlapping places (pushing them aside / expanding the map) and
   * keeps a non-empty label on each shelf; otherwise numbers them "Shelf N".
   */
  function addShelves(shelves: Shelf[]): { placeIds: string[]; snapshot: Snapshot; moved: number; grown: boolean } {
    const snapshot: Snapshot = { items, products, layouts };
    if (!shelves.length) return { placeIds: [], snapshot, moved: 0, grown: false };
    // One box for the whole block so walkways inside stay; gap keeps neighbours off.
    const box = boundsOf(shelves.map((s) => footprint(s)));
    const reserved = box ? [box] : shelves.map((s) => footprint(s));
    const preferAcross = shelves[0].orientation === 'vertical' ? 'x' as const : 'y' as const;
    const cleared = clearFor(layout, reserved, { preferAcross, gap: 1 });
    let next = cleared.layout;
    const sx = cleared.shift.x;
    const sy = cleared.shift.y;
    const placeIds: string[] = [];
    for (const s of shelves) {
      const label = s.label.trim() || nextLabel(next, 'shelf');
      const shelf: Shelf = {
        ...s,
        id: `s-${newId()}`,
        label,
        x: s.x + sx,
        y: s.y + sy,
        categories: s.categories ?? [],
      };
      next = { ...next, places: [...next.places, shelf] };
      placeIds.push(shelf.id);
    }
    // A multi-shelf stamp is one block: keep them grouped for later moves.
    if (placeIds.length > 1) next = groupPlaces(next, placeIds);
    replaceLayout(next);
    return {
      placeIds,
      snapshot,
      moved: Object.keys(cleared.shiftById).length,
      grown: Object.keys(cleared.grown).length > 0 || !!sx || !!sy,
    };
  }

  /**
   * Adds a block beside what's selected (see core/plus.ts): shelves and/or an area, a new walkway label or an existing one
   * carried on, as one change. Neighbours make room (a square apart) and the map grows if it has to.
   */
  function addBlock(b: PlusBlock): { placeIds: string[]; aisleRect?: Rect; snapshot: Snapshot; moved: number; grown: boolean } {
    const snapshot: Snapshot = { items, products, layouts };
    const reserved = [...b.shelves.map((s) => footprint(s)), ...(b.area ? [b.area] : [])];
    const box = boundsOf(reserved);
    const preferAcross = b.shelves[0] ? (b.shelves[0].orientation === 'vertical' ? 'x' as const : 'y' as const) : undefined;
    const cleared = clearFor(layout, box ? [box] : reserved, { preferAcross, gap: 1 });
    let next = cleared.layout;
    const { x: sx, y: sy } = cleared.shift;
    const move = (r: Rect): Rect => ({ ...r, x: r.x + sx, y: r.y + sy });
    const placeIds: string[] = [];
    for (const sh of b.shelves) {
      const shelf: Shelf = { ...sh, id: `s-${newId()}`, label: sh.label.trim() || nextLabel(next, 'shelf'), x: sh.x + sx, y: sh.y + sy, categories: sh.categories ?? [] };
      next = { ...next, places: [...next.places, shelf] };
      placeIds.push(shelf.id);
    }
    if (b.area) {
      const area: Area = { kind: 'area', id: `a-${newId()}`, label: nextLabel(next, 'area'), ...move(b.area), categories: [] };
      next = { ...next, places: [...next.places, area] };
      placeIds.push(area.id);
    }
    let aisleRect: Rect | undefined;
    if (b.aisle) {
      aisleRect = move(b.aisle.rect);
      if (b.aisle.label) next = addAisle(next, aisleRect, b.aisle.label).layout;
    }
    if (b.stretch) {
      const add = move(b.stretch.add);
      next = {
        ...next,
        aisles: (next.aisles ?? []).map((a) => {
          if (a.id !== b.stretch!.id) return a;
          const x = Math.min(a.x, add.x);
          const y = Math.min(a.y, add.y);
          return { ...a, x, y, w: Math.max(a.x + a.w, add.x + add.w) - x, h: Math.max(a.y + a.h, add.y + add.h) - y };
        }),
      };
    }
    if (placeIds.length > 1) next = groupPlaces(next, placeIds);
    replaceLayout(next);
    return { placeIds, aisleRect, snapshot, moved: Object.keys(cleared.shiftById).length, grown: Object.keys(cleared.grown).length > 0 || !!sx || !!sy };
  }

  // ---- Aisle brush ----
  const brush: Brush = { ...DEFAULT_BRUSH, ...display.brush };

  /**
   * One brush step: paints the sides along the next squares in `dir` and
   * moves you there. Returns what Back up restores (the store and saved spots).
   */
  function brushStep(dir: Direction, avoid: Rect[]): { snapshot: Snapshot; from: Point; painted: number; blocked: number; lane: Rect; shift: Point } {
    const snapshot: Snapshot = { items, products, layouts };
    const r = paintStep(layout, position, dir, brush, avoid);
    replaceLayout(r.layout);
    setProducts((prev) => prev.map((p) => {
      const k = p.locations?.[layout.id];
      const nk = k ? r.rekey(k) : k;
      return nk !== k ? { ...p, locations: { ...p.locations, [layout.id]: nk! } } : p;
    }));
    setPos({ layoutId: layout.id, point: r.position });
    return { snapshot, from: position, painted: r.painted, blocked: r.blocked, lane: r.lane, shift: r.shift };
  }

  /** Back up one brush step: the store and saved spots as they were, and you where you were. Items you ticked stay ticked. */
  function brushBack(step: { snapshot: Snapshot; from: Point }, original: Point) {
    if (step.snapshot.layouts) setLayouts(() => step.snapshot.layouts!);
    setProducts(() => step.snapshot.products);
    setPos({ layoutId: layout.id, point: original });
  }

  /** Turns a shelf the other way round where the shopper stands. Returns what Undo restores, or nothing if it can't turn. */
  function turnShelfHere(shelfId: string, pairId?: string): Snapshot | undefined {
    const snapshot: Snapshot = { items, products, layouts };
    const r = pairId ? turnPair(layout, shelfId, pairId, position) : turnShelf(layout, shelfId, position);
    if (!r) return undefined;
    replaceLayout(r.layout);
    setProducts((prev) => prev.map((p) => {
      const k = p.locations?.[layout.id];
      const nk = k ? r.rekey(k) : k;
      return nk !== k ? { ...p, locations: { ...p.locations, [layout.id]: nk! } } : p;
    }));
    return snapshot;
  }

  // ---- Where things are, in plain words ("aisle 7, left") ----

  // Check-off order per trip, per store (on this phone only), for learning the layout later.
  const [trips, setTrips] = usePersistentState<Trip[]>('aw.trips', []);
  tripsNow.current = trips;

  // ---- Learning how the store is arranged from the trips ----
  /** This store's trip in progress (first and last check-off), for the trip-done summary. */
  const currentTrip = useMemo(() => {
    const mine = trips.filter((t) => t.layoutId === layout.id);
    const t = mine[mine.length - 1];
    if (!t?.picks.length) return undefined;
    const last = t.picks[t.picks.length - 1].at;
    return Date.now() - last > TRIP_GAP ? undefined : { first: t.picks[0].at, last };
  }, [trips, layout.id]);
  /** "Where's the door?": asked once per store after a trip, with where the trips tend to start. */
  const doorAsk = useMemo(() => doorQuestion(layout, trips, catalog), [layout, trips, catalog]);
  /** What all the trips here say (including one in progress): for the one question. */
  // The store as the app reads it: each place's categories include what's put there (see holdings.ts).
  const shownLayout = useMemo(() => withHoldings(layout, products, new Map(categories.map((c) => [c.id, c.name]))), [layout, products, categories]);

  const learned = useMemo(() => learnArrangement(layout, products, trips, catalog), [layout, products, trips, catalog]);
  // Check-off order updates the map on its own. A stamp on the layout makes the rebuild above read the new trips.
  const learnedKey = JSON.stringify({ stamp: learned.stamp, at: learned.itemAt });
  useEffect(() => {
    if (!layout.gen?.enabled || !learned.stamp) return;
    const sameAt = JSON.stringify(layout.gen.itemAt ?? {}) === JSON.stringify(learned.itemAt ?? {});
    if (layout.gen.orderStamp === learned.stamp && sameAt) return;
    setLayouts((prev) => prev.map((x) => {
      if (x.id !== layout.id || !x.gen) return x;
      if (x.gen.orderStamp === learned.stamp && JSON.stringify(x.gen.itemAt ?? {}) === JSON.stringify(learned.itemAt ?? {})) return x;
      return { ...x, gen: { ...x.gen, orderStamp: learned.stamp, itemAt: learned.itemAt ?? {}, key: undefined } };
    }));
    // A template or empty-shelf store is learning from trips. The map updates; the shopper is not told.
    const learning = layout.gen?.template !== undefined || !!layout.gen?.blank;
    if (learning) tripQuiet.current = true;
    if (learned.notice && !learning) setNotice(`Map updated from your trips: ${learned.notice}.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [learnedKey, layout.id]);

  /** How this store labels its shelves ("B12"), or back to aisle numbers. Earlier shelf answers are read again in the new style. */
  function setLabels(style: LabelStyle | undefined): Snapshot {
    const snapshot = snapshotNow();
    setLayouts((prev) => prev.map((l) => (l.id === layout.id ? { ...l, labels: style } : l)));
    if (style) {
      setProducts((prev) => prev.map((p) => {
        const c = p.clues?.[layout.id];
        if (c?.kind !== 'shelf') return p;
        const r = parseLabel(style, c.code);
        if (!r) return p;
        return { ...p, clues: { ...p.clues, [layout.id]: { ...c, section: r.section, ...(r.shelf !== undefined ? { shelf: r.shelf } : { shelf: undefined }) } } };
      }));
    }
    return snapshot;
  }
  /** The blocks of shelving on this store's generated map, and which way each runs (for Store settings). */
  const storeBlocks = useMemo(() => {
    const m = storeModel(layout, products, trips, catalog);
    const gen = layout.gen;
    const out: { ref: string; name: string; dir: 'vertical' | 'horizontal'; group: boolean; shape?: SectionShape }[] = [];
    for (const g of gen?.aisleGroups ?? []) out.push({ ref: `aisles:${g.from}`, name: `Aisles ${g.from}–${g.to}`, dir: gen?.directions?.[`aisles:${g.from}`] ?? 'horizontal', group: true });
    for (const b of m.blocks) out.push({ ref: `block:${b.section}`, name: `Section ${b.section}`, dir: gen?.directions?.[`block:${b.section}`] ?? 'vertical', group: false, shape: gen?.shapes?.[`block:${b.section}`] ?? 'long' });
    return out;
  }, [products, layout, trips, catalog]);
  /** Which arrangement settings this store's map has (for Store settings). */
  const layoutHas = useMemo(() => {
    const m = storeModel(layout, products, trips, catalog);
    const back = unplacedBack(m).map((d) => DEPTS.find((x) => x.id === d)!.name);
    const has = relevant(m);
    return { aisles: has.includes('aisleOne'), produce: has.includes('produce') && m.sections.some((x) => x.dept === 'produce' && !x.wall), backWall: back.length >= 2 ? [back[0], back[back.length - 1]] as [string, string] : undefined };
  }, [products, layout, trips, catalog]);
  /** The shopper's answer to the layout question (undefined: not sure). */
  function answerLayout(q: LayoutQuestion, option: number | undefined) {
    const gen = layout.gen;
    if (!gen) return;
    if (option === undefined) {
      setGen({ skipped: [...(gen.skipped ?? []), q.setting] });
      return;
    }
    setGen({ ...q.options[option].patch, sure: [...(gen.sure ?? []), q.setting] });
    setNotice('Thanks – the map is updated.');
  }
  function endTrip() {
    setTrips((prev) => startTrip(prev, layout.id, Date.now()));
    setMapChanges((prev) => ({ ...prev, [layout.id]: [] }));
  }
  function notePick(item: ListItem, picked: boolean) {
    const product = productFor(item, catalog);
    setTrips((prev) => (picked
      ? recordPick(prev, layout.id, { ...(product && { productId: product.id }), name: product?.name ?? item.name, at: Date.now() })
      : unrecordPick(prev, layout.id, product?.name ?? item.name)));
  }

  /** Saves where a list item is in this store (on its master-list item, creating one if needed). Returns what Undo restores. */
  function setClue(item: ListItem, clue: Clue | undefined): Snapshot {
    const snapshot: Snapshot = { items, products, layouts };
    const apply = (p: Product): Product => {
      const clues = { ...p.clues };
      if (clue) clues[layout.id] = clue;
      else delete clues[layout.id];
      return { ...p, clues };
    };
    const product = productFor(item, catalog);
    if (product) {
      setProducts((prev) => prev.map((p) => (p.id === product.id ? apply(p) : p)));
      if (item.productId !== product.id) setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, productId: product.id } : i)));
    } else {
      const created = apply(newProduct(item.name));
      setProducts((prev) => [...prev, created]);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, productId: created.id } : i)));
    }
    return snapshot;
  }

  /**
   * (For testing the map; to be removed.) Forgets where these items are in this store: saved spots and answers.
   * Returns what Undo restores.
   */
  function clearWhere(list: ListItem[]): Snapshot {
    const snapshot: Snapshot = { items, products, layouts };
    const ids = new Set(list.map((i) => productFor(i, catalog)?.id).filter(Boolean));
    setProducts((prev) => prev.map((p) => {
      if (!ids.has(p.id)) return p;
      const { [layout.id]: _l, ...locations } = p.locations ?? {};
      const { [layout.id]: answer, ...clues } = p.clues ?? {};
      void _l;
      // The answer still shapes the map (so it doesn't rebuild); the item just isn't placed any more, not even
      // by its kind, until it's answered again.
      return {
        ...p, locations, clues,
        ...(answer && { mapClues: { ...p.mapClues, [layout.id]: answer } }),
        clearedAt: [...new Set([...(p.clearedAt ?? []), layout.id])],
      };
    }));
    return snapshot;
  }

  /** Whether to ask "Where was it?" at check-off in this store. */
  const askWhere = !display.noAskStores?.includes(layout.id);
  /**
   * A template store (or empty shelves) learns sections from check-off order.
   * While that is on, check-off does not ask where something was. A map drawn
   * only from those answers still asks: turning the map on there is what
   * draws the answers, not a trip the shopper is taking.
   */
  const tripLearning = !!layout.gen?.enabled && (layout.gen.template !== undefined || !!layout.gen.blank);
  const setAskWhere = (on: boolean) => setDisplay((d) => ({
    ...d,
    noAskStores: on ? (d.noAskStores ?? []).filter((id) => id !== layout.id) : [...(d.noAskStores ?? []).filter((id) => id !== layout.id), layout.id],
  }));

  /** Changes a list item's primary category (on its master-list item, creating one if needed). Keeps any extra categories. */
  function setItemCategory(item: ListItem, categoryId: string | undefined) {
    const product = productFor(item, catalog);
    if (product) {
      setProducts((prev) => prev.map((p) => {
        if (p.id !== product.id) return p;
        if (!categoryId) {
          const next = { ...p };
          delete next.categoryId;
          delete next.extraCategoryIds;
          return next;
        }
        const next: Product = { ...p, categoryId };
        const extras = (p.extraCategoryIds ?? []).filter((id) => id !== categoryId);
        if (extras.length) next.extraCategoryIds = extras;
        else delete next.extraCategoryIds;
        return next;
      }));
      if (item.productId !== product.id) setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, productId: product.id } : i)));
      return;
    }
    const created: Product = { id: `p-${newId()}`, name: capitalize(item.name.trim()), ...(categoryId && { categoryId }) };
    setProducts((prev) => [...prev, created]);
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, productId: created.id } : i)));
  }

  /** Edits a shelf or area in the current store (build mode's edit panel). */
  /** Drags one end of these shelves (a block moves together). False if any of them would hit something. */
  function resizeEnds(shelves: Shelf[], end: RunEnd, delta: number): boolean {
    const r = placeShelfEnds(layout, shelves, end, delta);
    if (!r.ok) return false;
    if (r.layout !== layout) replaceLayout(r.layout);
    return true;
  }
  /** Drags one end of an aisle label that has no shelves. */
  function resizeAisleEnd(aisle: AisleLabel, end: RunEnd, delta: number): boolean {
    const r = placeAisleEnd(layout, aisle, end, delta);
    if (!r.ok) return false;
    if (r.layout !== layout) replaceLayout(r.layout);
    return true;
  }
  /** Moves pieces from the positions captured when the drag started. */
  function movePieces(pieces: { places: Place[]; aisles: AisleLabel[] }, dx: number, dy: number): boolean {
    const r = translatePieces(layout, pieces, dx, dy);
    if (!r.ok) return false;
    if (r.layout !== layout) replaceLayout(r.layout);
    return true;
  }
  /** Changes a shelf or area. Moving or resizing a shelf keeps its aisles; returns false if it would land on something. */
  function updatePlace(placeId: string, patch: Partial<Place>): boolean {
    const place = layout.places.find((p) => p.id === placeId);
    if (!place) return false;
    const geometry = ['x', 'y', 'length', 'orientation', 'w', 'h'].some((k) => k in patch);
    if (!geometry) {
      replaceLayout({ ...layout, places: layout.places.map((p) => (p.id === placeId ? { ...p, ...patch } as Place : p)) });
      return true;
    }
    const next = { ...place, ...patch } as Place;
    if (place.kind === 'shelf') {
      const r = moveShelf(layout, placeId, next as Partial<Shelf>);
      if (r.ok) {
        replaceLayout(r.layout);
        return true;
      }
      // Lengthening into neighbours: clear space. Moves/turns still refuse so
      // aisle bumping, swaps and drag-onto keep working.
      const onlyLonger = 'length' in patch
        && !(['x', 'y', 'orientation'] as const).some((k) => k in patch)
        && next.kind === 'shelf' && next.length > place.length;
      if (!onlyLonger) return false;
      const draft: StoreLayout = {
        ...layout,
        places: layout.places.map((p) => (p.id === placeId ? next : p)),
      };
      const preferAcross = next.orientation === 'vertical' ? 'x' as const : 'y' as const;
      replaceLayout(clearFor(draft, [footprint(next)], { exceptIds: [placeId], preferAcross }).layout);
      return true;
    }
    // An area takes the squares you give it and leaves everything else where
    // it is. Clearing a gap used to shove neighbours and grow the store. The
    // shop map letterboxes with the store, so that growth moved the finger's
    // grid position and the next drag grew the area by the same amount again.
    const area = next as Area;
    if (!areaGeometryFits(layout, place as Area, footprint(area))) return false;
    replaceLayout({ ...layout, places: layout.places.map((p) => (p.id === placeId ? area : p)) });
    return true;
  }

  /**
   * Stocks places by hand: changes what several places hold in one step (a section moved from one shelf to another
   * changes both), and takes the saved spots off items that were put on a shelf for something no longer there (they
   * go by their kind again), in the active store or the one named. Returns what Undo restores.
   */
  function stockPlaces(patches: Record<string, Partial<Place>>, forgetSpots: string[] = [], layoutId = layout.id): Snapshot {
    const snapshot = snapshotNow();
    // Patch the latest layout. A section offer is accepted a moment later, after the map may have been rebuilt,
    // and writing the copy from when the offer was made would put the shelf back where it was.
    setLayouts((prev) => prev.map((l) => {
      if (l.id !== layoutId) return l;
      const next: StoreLayout = {
        ...l,
        places: l.places.map((p) => (patches[p.id] ? ({ ...p, ...patches[p.id] } as Place) : p)),
      };
      return keepEdits(l, syncAisles(next));
    }));
    if (forgetSpots.length) {
      const gone = new Set(forgetSpots);
      setProducts((prev) => prev.map((p) => {
        if (!gone.has(p.id) || !p.locations?.[layoutId]) return p;
        const { [layoutId]: _, ...locations } = p.locations;
        return { ...p, locations };
      }));
    }
    return snapshot;
  }

  /** Swaps a piece with the next one along its line (Meat ↔ Cheese on a wall); false if they can't swap. */
  function swapPlace(placeId: string, dx: number, dy: number): boolean {
    const r = swapAlong(layout, placeId, dx, dy);
    if (r) replaceLayout(r.layout);
    return !!r;
  }
  /** A piece dragged onto another in its line, from where it started: takes its place, the ones between move over. */
  function movePlaceOnto(placeId: string, ontoId: string, from: Point): boolean {
    const base = { ...layout, places: layout.places.map((p) => (p.id === placeId ? { ...p, x: from.x, y: from.y } : p)) };
    const next = moveOnto(base, placeId, ontoId);
    if (next) replaceLayout(next);
    return !!next;
  }

  // ---- Shelves that run further than the map shows (see extend.ts) ----
  const extendDue = useMemo(() => extensionsDue(shownLayout, products), [shownLayout, products]);
  /** Grows a shelf at one end; what's saved on it stays where it is. Returns what Undo restores. */
  function extendShelf(e: Extension): Snapshot | undefined {
    const shelf = layout.places.find((p): p is Shelf => p.id === e.placeId && p.kind === 'shelf');
    if (!shelf) return undefined;
    const snapshot = snapshotNow();
    const grown = extended(shelf, e.end, e.by);
    const rekey = rekeyResized(shelf, grown);
    replaceLayout({
      ...layout,
      places: layout.places.map((p) => (p.id === shelf.id ? grown : p)),
      reach: (layout.reach ?? []).filter((r) => !(r.placeId === shelf.id && r.end === e.end)),
    });
    setProducts((prev) => prev.map((p) => {
      const k = p.locations?.[layout.id];
      const nk = k ? rekey(k) : k;
      return nk !== k ? { ...p, locations: { ...p.locations, [layout.id]: nk! } } : p;
    }));
    return snapshot;
  }
  /** "Not really": that end isn't asked about again. */
  function keepShelfLength(e: Extension) {
    setLayouts((prev) => prev.map((l) => (l.id === layout.id ? { ...l, keepLength: [...new Set([...(l.keepLength ?? []), endKey(e.placeId, e.end)])] } : l)));
  }
  /** Something found just past a shelf's end. */
  function notePastEnd(r: ShelfReach) {
    setLayouts((prev) => prev.map((l) => (l.id === layout.id ? withReach(l, r) : l)));
  }

  // ---- "Where was it?" → where I'm standing ----
  /** What can be built or chosen where the shopper is standing. */
  const hereChoices = useMemo(() => hereOptions(layout, position), [layout, position]);
  /** Builds the choice where the shopper stands (or at `at`) and saves the item there. Returns what Undo restores and what was done. */
  function placeHere(productId: string, o: HereOption, at?: Point): { snapshot: Snapshot; note: string; spotKey?: string } | undefined {
    const product = catalog.productById.get(productId);
    if (!product) return undefined;
    const category = product.categoryId ? catalog.categoryById.get(product.categoryId) : undefined;
    const r = buildHere(layout, at ?? position, o, category);
    if (!r) return undefined;
    const snapshot = snapshotNow();
    if (r.layout !== layout) replaceLayout(r.layout);
    setProducts((prev) => prev.map((p) => {
      const k = p.locations?.[layout.id];
      const nk = k && r.rekey ? r.rekey(k) : k;
      if (p.id === productId && r.spotKey) return { ...p, locations: { ...p.locations, [layout.id]: r.spotKey }, notAt: p.notAt?.filter((id) => id !== layout.id) };
      return nk !== k ? { ...p, locations: { ...p.locations, [layout.id]: nk! } } : p;
    }));
    return { snapshot, note: r.note, spotKey: r.spotKey };
  }

  /** "Where was it?" → Open: a table, case or stand dragged onto the map (shelves under it are cut) with the item saved on it. */
  function placeOpenArea(productId: string, rect: Rect, opts: { label?: string; temp?: import('./core/types').Temp }): { snapshot: Snapshot; note: string; cut: number } | undefined {
    const product = catalog.productById.get(productId);
    if (!product) return undefined;
    const plan = planOpenArea(layout, products, rect, { ...opts, categoryId: product.categoryId });
    const snapshot = snapshotNow();
    replaceLayout(plan.layout);
    setProducts(() => plan.products.map((p) => (p.id === productId
      ? { ...p, locations: { ...p.locations, [layout.id]: plan.spotKey }, notAt: p.notAt?.filter((id) => id !== layout.id) }
      : p)));
    const extras = [plan.cut ? `${plan.cut} shel${plan.cut === 1 ? 'f' : 'ves'} cut` : '', plan.moved ? `moved ${plan.moved}` : '', plan.grown ? 'map grew' : ''].filter(Boolean).join(' · ');
    return { snapshot, note: `New ${plan.area.label}${extras ? ` (${extras})` : ''}.`, cut: plan.cut };
  }

  /** What Undo puts back for a change to the current store. */
  const snapshotNow = (): Snapshot => ({ items, products, layouts, allItems, lists, activeList: listId });

  /** Adds an area covering `rect` (or a 6×4 centred on a tap). Clears neighbours with a 1-square gap. */
  function addArea(rect: Rect, label?: string, stocks?: { categories?: string[]; temp?: import('./core/types').Temp }): { placeId: string; label: string; snapshot: Snapshot; moved: number; grown: boolean } {
    const snapshot = snapshotNow();
    const id = `a-${newId()}`;
    const name = label?.trim() || nextLabel(layout, 'area');
    const place: Area = { kind: 'area', id, label: name, x: rect.x, y: rect.y, w: Math.max(1, rect.w), h: Math.max(1, rect.h), categories: [...(stocks?.categories ?? [])], ...(stocks?.temp && { temp: stocks.temp }) };
    const cleared = clearFor(layout, [footprint(place)], { gap: 1 });
    const placed: Place = {
      ...place,
      x: place.x + cleared.shift.x,
      y: place.y + cleared.shift.y,
    };
    replaceLayout({ ...cleared.layout, places: [...cleared.layout.places, placed] });
    return {
      placeId: id,
      label: name,
      snapshot,
      moved: Object.keys(cleared.shiftById).length,
      grown: Object.keys(cleared.grown).length > 0 || !!cleared.shift.x || !!cleared.shift.y,
    };
  }

  /** A short shelf on open floor at `at` (a few squares). Vertical first, then sideways. */
  function addShortShelf(at: Point): { placeId: string; snapshot: Snapshot } | undefined {
    const made = (orientation: Orientation) => buildHere(layout, at, { kind: 'shelf', orientation, label: 'New shelf' });
    const r = made('vertical') ?? made('horizontal');
    const placeId = r?.spotKey ? parseExactKey(r.spotKey)?.placeId : undefined;
    if (!r?.spotKey || !placeId || r.layout === layout) return undefined;
    const snapshot = snapshotNow();
    replaceLayout(r.layout);
    return { placeId, snapshot };
  }

  /** A 2×2 area (1×1 when the cell is tight) at `at`, stocked with the item's category when given. */
  function addSmallArea(at: Point, opts?: { label?: string; categoryId?: string }): { placeId: string; spotKey: string; snapshot: Snapshot } | undefined {
    const made = smallAreaAt(layout, at, opts);
    if (!made) return undefined;
    const snapshot = snapshotNow();
    replaceLayout(made.layout);
    return { placeId: made.area.id, spotKey: made.spotKey, snapshot };
  }

  /** Adds a shelf (10 squares) or area (6 × 4) centred where the map was tapped. */
  function addPlaceAt(kind: 'shelf-v' | 'shelf-h' | 'area', at: Point): { placeId: string; label: string; snapshot: Snapshot; moved: number; grown: boolean } {
    if (kind === 'area') return addArea({ x: at.x - 3, y: at.y - 2, w: 6, h: 4 });
    const snapshot = snapshotNow();
    const id = `s-${newId()}`;
    const place: Place = {
      kind: 'shelf', id, label: nextLabel(layout, 'shelf'),
      orientation: kind === 'shelf-h' ? 'horizontal' : 'vertical',
      x: kind === 'shelf-h' ? at.x - 5 : at.x,
      y: kind === 'shelf-h' ? at.y : at.y - 5,
      length: 10, categories: [],
    };
    const preferAcross = place.orientation === 'vertical' ? 'x' as const : 'y' as const;
    const cleared = clearFor(layout, [footprint(place)], { preferAcross, gap: 1 });
    const placed: Place = {
      ...place,
      x: place.x + cleared.shift.x,
      y: place.y + cleared.shift.y,
    };
    replaceLayout({ ...cleared.layout, places: [...cleared.layout.places, placed] });
    return {
      placeId: id,
      label: place.label,
      snapshot,
      moved: Object.keys(cleared.shiftById).length,
      grown: Object.keys(cleared.grown).length > 0 || !!cleared.shift.x || !!cleared.shift.y,
    };
  }

  /** Puts the entrance or checkout on a square of the map (the tapped one, or where it was dragged). */
  function markAt(which: 'entrance' | 'checkout', at: Point) {
    setLayouts((prev) => prev.map((l) => {
      if (l.id !== layout.id) return l;
      const moved = keepEdits(l, { ...l, [which]: { x: clamp(at.x, 0, l.width - 1), y: clamp(at.y, 0, l.height - 1) } });
      // Setting the door by hand answers the first-time door step.
      if (which === 'entrance' && moved.gen?.setup === 'entrance') {
        const { setup: _s, ...gen } = moved.gen;
        return { ...moved, gen };
      }
      return moved;
    }));
  }

  // ---- Aisle labels ----
  const aisleApi = {
    add(rect: Rect, label: string): { id: string; snapshot: Snapshot } {
      const snapshot = snapshotNow();
      const r = addAisle(layout, rect, label);
      replaceLayout(r.layout);
      return { id: r.aisle.id, snapshot };
    },
    /** Labels each walkway "Aisle N", in order, as one change. */
    numberAll(rects: Rect[]): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(numberWalkways(layout, rects));
      return snapshot;
    },
    rename(id: string, label: string) {
      replaceLayout(renameAisle(layout, id, label));
    },
    remove(id: string): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(removeAisle(layout, id));
      return snapshot;
    },
    /** Moves whole aisles (labels and both shelves). False if there's no room. */
    move(ids: string | string[], dx: number, dy: number): boolean {
      const r = moveAisles(layout, ([] as string[]).concat(ids), dx, dy);
      if (r.ok) replaceLayout(r.layout);
      return r.ok;
    },
    /** Turns whole aisles a quarter turn, as one block. Undefined if there's no room. */
    turn(ids: string | string[]): Snapshot | undefined {
      const snapshot = snapshotNow();
      const r = turnAisles(layout, ([] as string[]).concat(ids));
      if (!r.ok) return undefined;
      replaceLayout(r.layout);
      return snapshot;
    },
    /** Deletes aisles with their shelves (keeping shelves another aisle still uses). */
    deleteMany(ids: string[]): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(pruneGroups(deleteAisles(layout, ids)));
      return snapshot;
    },
    /** Groups the selection so it moves as one. */
    group(ids: string[]): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(groupPlaces(layout, ids));
      return snapshot;
    },
    /** Ungroups the selection. */
    ungroup(ids: string[]): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(ungroupPlaces(layout, ids));
      return snapshot;
    },
    /** What a dragged box touches: aisles and places. */
    within: (box: Rect) => selectionIn(layout, box),
    /**
     * Makes generated aisles (by label id "g-aisle-7"…) their own block, running side to side to
     * start; the map then asks where the block is. Undefined if they aren't a run of numbered aisles.
     */
    makeBlock(ids: string[]): Snapshot | undefined {
      const gen = layout.gen;
      const labels = ids.map((id) => /^g-aisle-(.+)$/.exec(id)?.[1]);
      if (!gen?.enabled || labels.some((x) => !x)) return undefined;
      const nums = labels.map((x) => aisleNumber(x!)).sort((a, b) => a - b);
      if (nums.some(Number.isNaN)) return undefined;
      const sorted = [...labels].sort((a, b) => aisleNumber(a!) - aisleNumber(b!)) as string[];
      const from = sorted[0];
      const to = sorted[sorted.length - 1];
      const inRange = (id: string) => {
        const m = /^g-(?:aisle|shelf)-([^-]+)/.exec(id);
        const n = m ? aisleNumber(m[1]) : NaN;
        return n >= nums[0] && n <= nums[nums.length - 1];
      };
      const others = (gen.aisleGroups ?? []).filter((g) => aisleNumber(g.to) < nums[0] || aisleNumber(g.from) > nums[nums.length - 1]);
      return setGen({
        aisleGroups: [...others, { from, to }],
        directions: { ...gen.directions, [`aisles:${from}`]: 'horizontal' },
        // These aisles follow the block now, not edits made to them before.
        locked: gen.locked.filter((id) => !inRange(id)),
      });
    },
    /** Numbers every numbered aisle 1, 2, 3… from the back block, door side first. */
    renumber(): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(renumberAisles(layout));
      return snapshot;
    },
    /** Renames a selection of aisles/shelves from `start` in geometric order. */
    renumberFrom(ids: string[], start: string, flip = false): Snapshot {
      const snapshot = snapshotNow();
      replaceLayout(renumberSelection(layout, ids, start, { flip }));
      return snapshot;
    },
    /** Clears the shelves under an area (splitting them round it). */
    cutUnder(areaId: string): { snapshot: Snapshot; cut: number } {
      const snapshot = snapshotNow();
      const area = layout.places.find((p) => p.id === areaId);
      if (!area || area.kind !== 'area') return { snapshot, cut: 0 };
      const r = cutUnder(layout, products, { x: area.x, y: area.y, w: area.w, h: area.h });
      if (r.cut) { replaceLayout(r.layout); setProducts(() => r.products); }
      return { snapshot, cut: r.cut };
    },
    /** Cuts a cross aisle through the shelves under `box`. */
    cut(box: Rect, numbers: CutNumbers): { snapshot: Snapshot; cut: number; renamed: string[] } {
      const snapshot = snapshotNow();
      const r = cutAisles(layout, products, box, numbers);
      if (!r.cut) return { snapshot, cut: 0, renamed: [] };
      replaceLayout(r.layout);
      setProducts(() => r.products);
      return { snapshot, cut: r.cut, renamed: r.renamed };
    },
  };

  // ---- Store settings (build mode) ----

  function renameStore(name: string) {
    replaceLayout({ ...layout, name });
  }

  /** Changes the store's size, keeping everything inside the walls. */
  function resizeStore(width: number, height: number) {
    const next = { ...layout, width: clamp(width, 10, 150), height: clamp(height, 10, 150) };
    const inside = (p: Point) => ({ x: Math.min(p.x, next.width - 1), y: Math.min(p.y, next.height - 1) });
    replaceLayout(clipAisles({ ...next, entrance: inside(layout.entrance), checkout: inside(layout.checkout), places: layout.places.map((p) => clampPlace(p, next)) }));
  }

  /** A copy of the current store (with its item locations), and switches to it. */
  function copyStore() {
    const id = `l-${newId()}`;
    const copy: StoreLayout = { ...structuredClone(layout), id, name: `${layout.name} copy` };
    setLayouts((prev) => [...prev, copy]);
    copyItemLocations(layout.id, id);
    setActiveId(id);
  }

  /** Name, address and notes (the store card). An empty address or note is taken off. */
  function setStoreDetails(patch: Partial<Pick<StoreLayout, 'name' | 'address' | 'notes'>>) {
    const next = { ...layout, ...patch };
    if (!next.address?.trim()) delete next.address;
    if (!next.notes?.trim()) delete next.notes;
    replaceLayout(next);
  }

  /** Remembers where the store is: from the phone (asked only now, because the shopper tapped), or forgets it. */
  function setStoreLocation(mode: 'here' | 'clear') {
    if (mode === 'clear') {
      const { geo: _g, ...rest } = layout;
      replaceLayout(rest);
      return;
    }
    locate((p) => {
      setLayouts((prev) => prev.map((l) => (l.id === layout.id ? { ...l, geo: p } : l)));
      setNotice(`${layout.name} will be picked when you’re here.`);
    }, () => setNotice('Location isn’t available. Check that this site may use your location.'));
  }

  /** Deletes the current store (not the last one), after asking. Returns false if it wasn't deleted. */
  function deleteStore(): boolean {
    if (layouts.length <= 1) return false;
    if (!confirm(`Delete “${layout.name}”? This can’t be undone.`)) return false;
    return !!deleteStoreNow();
  }

  /** Deletes the current store (not the last one) and what was saved for it; returns what Undo restores. */
  function deleteStoreNow(): Snapshot | undefined {
    if (layouts.length <= 1) return undefined;
    const snapshot = snapshotNow();
    const gone = layout.id;
    setDeletedStore({ id: gone, name: layout.name, snapshot });
    const rest = layouts.filter((l) => l.id !== gone);
    setLayouts(() => rest);
    setActiveId(rest[0].id);
    // Drop per-store product facts for the deleted layout.
    setProducts((prev) => prev.map((p) => {
      const locations = p.locations ? { ...p.locations } : undefined;
      if (locations) delete locations[gone];
      const clues = p.clues ? { ...p.clues } : undefined;
      if (clues) delete clues[gone];
      const prices = p.prices ? { ...p.prices } : undefined;
      if (prices) delete prices[gone];
      const notAt = p.notAt?.filter((id) => id !== gone);
      return {
        ...p,
        locations: locations && Object.keys(locations).length ? locations : undefined,
        clues: clues && Object.keys(clues).length ? clues : undefined,
        prices: prices && Object.keys(prices).length ? prices : undefined,
        notAt: notAt?.length ? notAt : undefined,
      };
    }));
    return snapshot;
  }

  function resetDemo(): Snapshot {
    const snapshot = snapshotNow();
    replaceLayout(structuredClone(demoLayout));
    return snapshot;
  }

  function deletePlace(placeId: string) {
    replaceLayout(pruneGroups({ ...layout, places: layout.places.filter((p) => p.id !== placeId) }));
  }

  function renamePlace(placeId: string, label: string) {
    replaceLayout({ ...layout, places: layout.places.map((p) => (p.id === placeId ? { ...p, label } : p)) });
  }

  function addAreaHere(): { placeId: string; snapshot: Snapshot } | undefined {
    const r = areaHere(layout, position);
    if (!r) return undefined;
    const snapshot = { items, products, layouts };
    replaceLayout(r.layout);
    return { placeId: r.area.id, snapshot };
  }

  function stepTo(dir: Direction) {
    const r = step(layout, position, dir);
    if (r.layout !== layout) replaceLayout(r.layout);
    setPos({ layoutId: layout.id, point: r.position });
  }

  function markHere(which: 'entrance' | 'checkout'): Snapshot {
    const snapshot: Snapshot = { items, products, layouts };
    replaceLayout({ ...layout, [which]: floor.snap(position) });
    return snapshot;
  }

  // ---- Which store: by location ----
  const [storesOpen, setStoresOpen] = useState(false);
  const [here, setHere] = useState<GeoPoint>();
  const [locating, setLocating] = useState<'finding' | 'off' | 'ok'>('off');
  /** Asks the phone where we are (it may ask permission the first time). */
  function locate(then?: (p: GeoPoint) => void, fail?: () => void) {
    if (!('geolocation' in navigator)) {
      setLocating('off');
      fail?.();
      return;
    }
    setLocating('finding');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setHere(p);
        setLocating('ok');
        then?.(p);
      },
      () => { setLocating('off'); fail?.(); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }
  function openStores() {
    setStoresOpen(true);
    locate();
  }
  // Walking into a store you've shopped at: pick it automatically (only if location is already allowed – never asks on its own).
  useEffect(() => {
    let cancelled = false;
    navigator.permissions?.query({ name: 'geolocation' as PermissionName }).then((s) => {
      if (cancelled || s.state !== 'granted') return;
      locate((p) => {
        const at = storeHere(layoutsRef.current, p);
        if (at && at.id !== activeIdRef.current) {
          setActiveId(at.id);
          setNotice(`You’re at ${at.name}. Tap the store name to change.`);
        }
      });
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const layoutsRef = useRef(layouts);
  layoutsRef.current = layouts;
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  /** A new, empty store where you're standing (it learns its layout as you shop). */
  function newStoreHere(name: string, templateId = DEFAULT_TEMPLATE_ID, aisles?: number, opts?: FromTemplateOpts) {
    const fresh = { ...storeFromTemplate(name, templateId, aisles, opts), ...(here && { geo: here }) };
    setLayouts((prev) => [...prev, fresh]);
    setActiveId(fresh.id);
    setPos({ layoutId: fresh.id, point: fresh.entrance });
    setView('list');
  }

  function saveStoreHere() {
    if (!here) return;
    setLayouts((prev) => prev.map((l) => (l.id === layout.id ? { ...l, geo: here } : l)));
    setNotice(`${layout.name} will be picked when you’re here.`);
  }

  function startStore(templateId = DEFAULT_TEMPLATE_ID, aisles?: number, opts?: FromTemplateOpts) {
    const fresh = storeFromTemplate(`New store ${layouts.length + 1}`, templateId, aisles, opts);
    setLayouts((prev) => [...prev, fresh]);
    setActiveId(fresh.id);
    setPos({ layoutId: fresh.id, point: fresh.entrance });
  }

  /** The step after the pictures: the departments on the walls, when the map has some to place. */
  function nextAfterDirection(): 'departments' | undefined {
    return layout.places.filter((p) => /^g-dept-/.test(p.id)).length >= 2 && !layout.gen?.wallOrder ? 'departments' : undefined;
  }

  /** Clears first-time setup on the active store (the door step). */
  function clearSetup() {
    setLayouts((prev) => prev.map((l) => {
      if (l.id !== layout.id || !l.gen?.setup) return l;
      if (!l.gen.enabled) {
        const { gen: _, ...rest } = l;
        return rest;
      }
      const { setup: __, ...gen } = l.gen;
      return { ...l, gen };
    }));
  }

  /** Sets (or clears, with `null`) where a master-list item is in the current store. */
  function setProductLocation(productId: string, spotKey: string | null) {
    setProducts((prev) => prev.map((p) => {
      if (p.id !== productId) return p;
      const locations = { ...p.locations };
      if (spotKey) locations[layout.id] = spotKey;
      else delete locations[layout.id];
      return { ...p, locations, notAt: p.notAt?.filter((id) => id !== layout.id) };
    }));
  }

  /** Forgets a product's price at the current store (the price was cleared on the list). */
  function clearProductPrice(productId: string) {
    setProducts((prev) => prev.map((p) => (p.id === productId ? clearStorePrice(p, layout.id) : p)));
  }

  /** Remembers a product's price at the current store (list-price learning). */
  function setProductPrice(productId: string, amount: number, unit?: ItemUnit) {
    setProducts((prev) => prev.map((p) => (p.id === productId ? setStorePrice(p, layout.id, amount, unit) : p)));
  }

  /**
   * Marks a list item as (not) available at the current store, adding it to the
   * master list if it's new. Returns what to restore for Undo.
   */
  function setAvailable(item: ListItem, available: boolean): QuickAddResult['snapshot'] {
    const snapshot = { items, products };
    const product = productFor(item, catalog);
    if (product) {
      setProducts((prev) => prev.map((p) => {
        if (p.id !== product.id) return p;
        const notAt = (p.notAt ?? []).filter((id) => id !== layout.id);
        return { ...p, notAt: available ? notAt : [...notAt, layout.id] };
      }));
    } else if (!available) {
      const created: Product = { ...newProduct(item.name), notAt: [layout.id] };
      setProducts((prev) => [...prev, created]);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, productId: created.id } : i)));
    }
    return snapshot;
  }

  /** A copied store starts with the same item locations, prices and "not sold here" settings. */
  function copyItemLocations(fromId: string, toId: string) {
    setProducts((prev) => prev.map((p) => ({
      ...p,
      locations: p.locations?.[fromId] ? { ...p.locations, [toId]: p.locations[fromId] } : p.locations,
      clues: p.clues?.[fromId] ? { ...p.clues, [toId]: p.clues[fromId] } : p.clues,
      prices: p.prices?.[fromId] ? { ...p.prices, [toId]: p.prices[fromId] } : p.prices,
      notAt: p.notAt?.includes(fromId) ? [...p.notAt, toId] : p.notAt,
    })));
  }

  // ---- Several lists ----

  /** How many things are still to buy on each list. */
  const listCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of allItems) if (!i.done) m.set(listOf(i), (m.get(listOf(i)) ?? 0) + 1);
    return m;
  }, [allItems]);

  const listDoneCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of allItems) if (i.done) m.set(listOf(i), (m.get(listOf(i)) ?? 0) + 1);
    return m;
  }, [allItems]);

  const listsSnapshot = (): Snapshot => ({
    items, products, layouts, allItems, lists, activeList: listId, purchases,
  });

  /** Shop view: union of active + Also-shop overlays (no copying onto active). */
  const trip = useMemo(
    () => shopTrip(allItems, listId, shopWith, lists, catalog),
    [allItems, listId, shopWith, lists, catalog],
  );
  const shopItems = useMemo(
    () => [...trip.toBuy.map((r) => r.item), ...trip.done.map((r) => r.item)].map((i) => pricedHere(i, productFor(i, catalog), layout.id)),
    [trip, catalog, layout.id],
  );
  const tripSourcesOf = useCallback((item: ListItem) => {
    const row = trip.toBuy.find((r) => r.item.id === item.id) ?? trip.done.find((r) => r.item.id === item.id);
    return row?.listIds ?? [listOf(item)];
  }, [trip]);
  const done = shopItems.filter((i) => i.done).length;

  /**
   * Applies Shop-view edits across the trip: check-off marks every matching
   * source row; remove drops the product on every trip list; clear-cart clears
   * done on the trip. Qty/price/name patch the representative row only.
   */
  const setShopItems = useCallback((fn: (prev: ListItem[]) => ListItem[]) => {
    setAllItems((all) => {
      const now = shopTrip(all, listId, shopWith, lists, catalog);
      const visible = [...now.toBuy.map((r) => r.item), ...now.done.map((r) => r.item)];
      const nextVisible = fn(visible);
      const nextById = new Map(nextVisible.map((i) => [i.id, i]));
      const removed = visible.filter((v) => !nextById.has(v.id));

      // Clear cart: every done row left and to-buy rows kept → empty the universal cart.
      if (
        removed.length > 0
        && removed.every((r) => r.done)
        && nextVisible.length === visible.filter((v) => !v.done).length
        && nextVisible.every((n) => visible.some((v) => v.id === n.id && !v.done))
      ) {
        return clearCart(all);
      }

      let result = all.map((i) => (nextById.has(i.id) ? nextById.get(i.id)! : i));

      for (const v of removed) {
        const row = now.toBuy.find((r) => r.item.id === v.id) ?? now.done.find((r) => r.item.id === v.id);
        if (!row) {
          result = result.filter((i) => i.id !== v.id);
          continue;
        }
        result = result.filter((i) => !(row.listIds.includes(listOf(i)) && sameThing(i, row.item, catalog)));
      }

      for (const v of visible) {
        const n = nextById.get(v.id);
        if (!n || n.done === v.done) continue;
        const row = now.toBuy.find((r) => r.item.id === v.id) ?? now.done.find((r) => r.item.id === v.id);
        if (row) result = setTripItemDone(result, row, n.done, catalog);
      }

      return result;
    });
  }, [listId, shopWith, lists, catalog, setAllItems]);

  /** The cart is being cleared: remember what was in it (one purchase per product). */
  const recordPurchases = useCallback((cart: ListItem[]) => {
    const made = purchasesFromCart(cart, { id: layout.id, name: layout.name }, Date.now(), (i) => productFor(i, catalog)?.id);
    setPurchases((prev) => addPurchases(prev, made));
  }, [layout.id, layout.name, catalog, setPurchases]);

  /** Creates a list without switching to it. */
  function createList(name: string, shared = false): string {
    const id = `l-${newId()}`;
    setLists((prev) => [...(prev.some((l) => l.id === MAIN_LIST) ? prev : [...defaultLists, ...prev]), shared ? { id, name, shared: true } : { id, name }]);
    return id;
  }

  function renameList(id: string, name: string) {
    setLists((prev) => {
      const base = prev.some((l) => l.id === MAIN_LIST) ? prev : [...defaultLists, ...prev];
      return base.map((l) => (l.id === id ? { ...l, name } : l));
    });
  }

  /** Deletes a list and its items (not the main list). */
  function deleteList(id: string): Snapshot | undefined {
    if (id === MAIN_LIST) return undefined;
    const snapshot = listsSnapshot();
    setLists((prev) => prev.filter((l) => l.id !== id));
    setAllItems((all) => removeList(all, id));
    if (listId === id) setActiveListId(MAIN_LIST);
    return snapshot;
  }

  /** Copies what's still to buy on other lists onto this one. Returns what Undo restores and the counts. */
  function combineInto(sources: string[]): { added: number; skipped: number; snapshot: Snapshot } {
    const snapshot: Snapshot = { items, products, layouts };
    const r = combineLists(allItems, listId, sources, catalog);
    setAllItems(() => r.items);
    return { added: r.added, skipped: r.skipped, snapshot };
  }

  function moveItemTo(itemId: string, toList: string): { snapshot: Snapshot; moved: boolean; skipped: boolean } {
    const snapshot = listsSnapshot();
    const r = moveItem(allItems, itemId, toList, catalog);
    if (r.moved) setAllItems(() => r.items);
    return { snapshot, moved: r.moved, skipped: r.skipped };
  }

  function copyItemTo(itemId: string, toList: string): { snapshot: Snapshot; copied: boolean; skipped: boolean } {
    const snapshot = listsSnapshot();
    const r = copyItem(allItems, itemId, toList, catalog);
    if (r.copied) setAllItems(() => r.items);
    return { snapshot, copied: r.copied, skipped: r.skipped };
  }

  /**
   * Adds names onto any list (active or not). Used when stocking a recipe list
   * without leaving the current trip.
   */
  function quickAddTo(targetListId: string, names: string[], mode: 'list' | 'cart', hereKey?: string): QuickAddResult {
    if (targetListId === listId) return quickAdd(names, mode, hereKey);
    const snapshot: Snapshot = { items, products, allItems, lists, activeList: listId };
    let nextProducts = products;
    let nextAll = allItems;
    const mine = () => itemsOn(nextAll, targetListId);
    const results: QuickAddResult['added'] = [];

    for (const raw of names) {
      const amount = parseAmount(raw);
      const name = amount.name;
      if (!name) continue;
      const extra = { ...(amount.qty && { qty: amount.qty }), ...(amount.note && { note: amount.note }) };
      let product = new Catalog(nextProducts, categories).exact(name);
      let saved: string | undefined;
      let conflict: QuickAddResult['added'][number]['conflict'];

      if (!product) {
        product = { ...newProduct(name, new Catalog(nextProducts, categories)), ...(hereKey && { locations: { [layout.id]: hereKey } }) };
        nextProducts = [...nextProducts, product];
        saved = hereKey;
      } else if (mode === 'cart' && hereKey) {
        const savedKey = product.locations?.[layout.id];
        const savedSpot = savedKey ? resolveSpot(savedKey, layout, catalog) : undefined;
        const soldHere = !product.notAt?.includes(layout.id);
        if (!savedSpot || !soldHere) {
          const updated: Product = {
            ...product,
            locations: savedSpot ? product.locations : { ...product.locations, [layout.id]: hereKey },
            notAt: product.notAt?.filter((id) => id !== layout.id),
          };
          nextProducts = nextProducts.map((p) => (p.id === updated.id ? updated : p));
          if (!savedSpot) saved = hereKey;
          product = updated;
        }
        if (savedSpot && savedKey && savedSpot.placeId !== hereKey.split(':')[0]) {
          conflict = { savedKey, hereKey };
        }
      }

      const pid = product.id;
      const waiting = mine().find((i) => !i.done && (i.productId === pid || productFor(i, catalog)?.id === pid));
      let itemId = waiting?.id;
      if (waiting && mode === 'cart') {
        nextAll = updateList(nextAll, targetListId, (prev) => prev.map((i) => (i.id === waiting.id ? { ...i, ...extra, done: true, productId: pid } : i)));
      } else if (waiting) {
        if (amount.qty || amount.note) nextAll = updateList(nextAll, targetListId, (prev) => prev.map((i) => (i.id === waiting.id ? { ...i, ...extra } : i)));
      } else {
        itemId = newId();
        const shown = normalize(name) === normalize(product.name) ? product.name : capitalize(name.trim());
        nextAll = updateList(nextAll, targetListId, (prev) => [...prev, { id: itemId!, name: shown, done: mode === 'cart', productId: pid, ...extra }]);
      }
      results.push({ productId: pid, name: product.name, isNew: !snapshot.products.some((p) => p.id === pid), savedAt: saved, alreadyOnList: !!waiting && mode === 'list', conflict, itemId });
    }

    setProducts(() => nextProducts);
    setAllItems(() => nextAll);
    return { snapshot, added: results };
  }

  function addToList(product: Product) {
    setItems((prev) => [...prev, { id: newId(), name: product.name, done: false, productId: product.id }]);
  }

  /** Opens the share chooser (Shop → list; Edit map → map). */
  function openShare(initial: { list: boolean; map: boolean; listId?: string }) {
    if (initial.list && !initial.map) setSharingId(initial.listId ?? listId);
    else setSending(initial);
  }

  /** Shares a list with the household, or makes it private again. */
  function shareList(id: string, shared: boolean) {
    setLists((prev) => {
      const base = prev.some((l) => l.id === MAIN_LIST) ? prev : [...defaultLists, ...prev];
      return setListShared(base, id, shared);
    });
  }

  const data = () => ({ items: allItems, products, categories, layouts });

  function importList(target: 'current' | { newName: string }) {
    if (!incoming || incoming === 'error' || incoming.kind !== 'list') return;
    let targetId = listId;
    let listLabel = lists.find((l) => l.id === listId)?.name ?? 'Shopping list';
    if (target !== 'current') {
      targetId = createList(target.newName.trim() || 'Shared list');
      listLabel = target.newName.trim() || 'Shared list';
      setActiveListId(targetId);
    }
    const r = applyListShare(incoming, data(), targetId);
    setCategories(() => r.categories);
    setProducts(() => r.products);
    setAllItems(() => r.items);
    setIncoming(null);
    setView('list');
    setNotice(`Added ${r.added} item${r.added === 1 ? '' : 's'} to “${listLabel}”${r.skipped ? ` (${r.skipped} already on it)` : ''}.`);
  }

  /** Adds pasted items (Listonic, plain text) to a list, skipping ones already waiting there. */
  function importItems(targetId: string, picked: SharedItem[], masterOnly: string[] = []) {
    const snapshot: Snapshot = { items, products, allItems, lists, activeList: listId };
    const r = applyListShare({ v: 1, kind: 'list', items: picked }, data(), targetId);
    const m = addToMasterList(masterOnly, r);
    setCategories(() => m.categories);
    setProducts(() => m.products);
    setAllItems(() => m.items);
    return { added: r.added, skipped: r.skipped, master: m.added, snapshot };
  }

  function importStore(replaceId?: string) {
    if (!incoming || incoming === 'error' || incoming.kind !== 'store') return;
    const r = applyStoreShare(incoming, data(), replaceId);
    setCategories(() => r.categories);
    setProducts(() => r.products);
    setLayouts(() => r.layouts);
    setActiveId(r.layoutId);
    setIncoming(null);
    setView('list');
    const name = r.layouts.find((l) => l.id === r.layoutId)?.name;
    setNotice(replaceId ? `Updated “${name}”.` : `Added “${name}”. You’re now shopping there.`);
  }

  function importBoth(opts: { listTarget: 'current' | { newName: string }; replaceStoreId?: string }) {
    if (!incoming || incoming === 'error' || incoming.kind !== 'both') return;
    let targetId = listId;
    let listLabel = lists.find((l) => l.id === listId)?.name ?? 'Shopping list';
    if (opts.listTarget !== 'current') {
      targetId = createList(opts.listTarget.newName.trim() || 'Shared list');
      listLabel = opts.listTarget.newName.trim() || 'Shared list';
      setActiveListId(targetId);
    }
    const r = applyBothShare(incoming, data(), targetId, opts.replaceStoreId);
    setCategories(() => r.categories);
    setProducts(() => r.products);
    setAllItems(() => r.items);
    setLayouts(() => r.layouts);
    setActiveId(r.layoutId);
    setIncoming(null);
    setView('list');
    const storeName = r.layouts.find((l) => l.id === r.layoutId)?.name;
    const storeBit = opts.replaceStoreId ? `Updated “${storeName}”` : `Added “${storeName}”`;
    setNotice(`${storeBit}. Added ${r.added} item${r.added === 1 ? '' : 's'} to “${listLabel}”${r.skipped ? ` (${r.skipped} already on it)` : ''}.`);
  }

  /** The four places you can be: Shop, Lists, Items, Stores (Lists/Items/Stores are the old Setup sub-tabs). */
  type NavTab = 'shop' | SetupTab;
  const navTab: NavTab = view === 'list' ? 'shop' : setupTab;
  const goTab = (id: NavTab) => {
    setListOptsOpen(false);
    setMenuOpen(false);
    setDisplay((d) => (d.buildMode ? { ...d, buildMode: false } : d));
    if (id === 'shop') {
      setView('list');
      return;
    }
    setView('setup');
    setSetupTab(id);
  };
  const menuPlace: MenuPlace = navTab;
  const headerChrome = screenChrome(display, menuPlace);
  const editingMap = menuPlace === 'stores' && !!display.buildMode;
  const menuListId = menuPlace === 'lists' && lists.some((l) => l.id === listsEditId) ? listsEditId : listId;

  const listsApi = {
    all: lists, current: listId, counts: listCounts, doneCounts: listDoneCounts,
    switchTo: setActiveListId,
    household: household.household?.name,
    create: createList, rename: renameList, remove: deleteList, combine: combineInto,
    preview: (sources: string[]) => combineLists(allItems, listId, sources, catalog),
    shopWith, setShopWith: (ids: string[]) => setShopWith(() => cleanShopWith(ids, listId, lists)),
  };

  // The tour cards show on Shop and on the Lists tab (the list-making steps are about the Lists tab's tools).
  const onShopTab = view === 'list';
  const onListsTab = view === 'setup' && setupTab === 'lists';
  const tourCardShown = !!tour.step && !layout.gen?.setup
    && (onShopTab || (onListsTab && (tour.step === 'add' || LISTS_STEPS.includes(tour.step))));
  const checklistShown = !tour.step && !!tour.started && !layout.gen?.setup && (onShopTab || onListsTab);
  const shoppingProps = {
    listsOpen,
    mapChanges: mapChanges[layout.id] ?? [],
    onSeenChange: seenChange,
    onListsClose: () => setListsOpen(false),
    onOpenLists: () => setListsOpen(true),
    onOpenStores: openStores,
    tourAdding: tourCardShown && tour.step === 'add',
    lists: listsApi,
    listSnapshot: listsSnapshot,
    purchases,
    recordPurchases,
    tripSourcesOf,
    moveItemTo,
    copyItemTo,
    quickAddTo,
    onListIds: (id: string) => new Set(itemsOn(allItems, id).filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[]),
    layout: shownLayout,
    layouts,
    floor,
    catalog,
    items: shopItems,
    setItems: setShopItems,
    setLocation,
    quickAdd,
    build: {
      pickUpHere, moveHereAndBuild, placeChosen, addShelves, addBlock, turnShelfHere, renamePlace, addAreaHere, stepTo, markHere,
      startStore, clearSetup, updatePlace, resizeEnds, resizeAisleEnd, movePieces, stockPlaces, swapPlace, movePlaceOnto, deletePlace, snapshot: snapshotNow, addPlaceAt, addArea, addShortShelf, addSmallArea, markAt, brushStep, brushBack, aisles: aisleApi,
      store: {
        layouts, renameStore, resizeStore, copyStore, deleteStore, setDetails: setStoreDetails, setLocation: setStoreLocation, deleteNow: deleteStoreNow, shareStore: () => openShare({ list: false, map: true }), resetDemo, isDemo: layout.id === demoLayout.id,
        gen: layout.gen, setGen, answers: products.filter((p) => p.clues?.[layout.id]).length, question: learned.question, answer: answerLayout, layoutHas, blocks: storeBlocks,
      },
    },
    setItemCategory,
    where: {
      ask: askWhere && !tripLearning, setAsk: setAskWhere, setClue, notePick, newTrip: endTrip, question: learned.question, answer: answerLayout, trip: currentTrip,
      place: (ref: string, placement: import('./core/types').Placement, dir?: import('./core/types').Orientation) => setGen({
        placements: { ...layout.gen?.placements, [ref]: placement },
        ...(dir && { directions: { ...layout.gen?.directions, [ref]: dir } }),
      }),
      skipPlacement: (ref: string) => { setGen({ placementsSkipped: [...(layout.gen?.placementsSkipped ?? []), ref] }); },
      setLabels,
      clearWhere,
      door: doorAsk,
      setDoor: (f: number | undefined) => {
        const gen = layout.gen;
        if (!gen) return undefined;
        if (f === undefined) {
          setGen({ skipped: [...(gen.skipped ?? []), 'entrance'], setup: undefined });
          return undefined;
        }
        return setGen({
          door: f,
          sure: [...(gen.sure ?? []), 'entrance'],
          locked: gen.locked.filter((id) => id !== 'g-entrance' && id !== 'g-checkout-point'),
          // A store from a template with aisles is asked which way round it is, with two pictures.
          setup: gen.template && gen.aisleCount && !(gen.sure ?? []).includes('aisleOne') ? 'direction' : nextAfterDirection(),
        });
      },
      /** Which way round the store is (Aisle 1 and Produce on the near or far side); undefined: not sure. */
      setOrientation: (side: 'near' | 'far' | undefined) => {
        const gen = layout.gen;
        if (!gen) return;
        if (!side) { setGen({ skipped: [...(gen.skipped ?? []), 'aisleOne', 'produce'], setup: nextAfterDirection() }); return; }
        setGen({ aisleOne: side, produce: side, sure: [...new Set([...(gen.sure ?? []), ...(['aisleOne', 'produce'] as const)])], setup: nextAfterDirection() });
      },
      /** The departments step's result: the walls as arranged (undefined: skipped). Ends first-time setup. */
      setDepartments: (wallOrder: import('./core/walls').WallOrder | undefined) => {
        const gen = layout.gen;
        if (!gen) return;
        // The walls follow this order now, even parts that were moved by hand.
        const locked = gen.locked.filter((id) => !/^g-(dept|wall)-/.test(id));
        setGen({ ...(wallOrder && { wallOrder, locked }), wallsOffered: true, setup: undefined });
      },
      clearSetup,
    },
    undo,
    shelves: { due: extendDue, extend: extendShelf, keep: keepShelfLength, notePastEnd },
    here: { options: hereChoices, place: placeHere, placeArea: placeOpenArea },
    setProductLocation,
    setProductPrice,
    clearProductPrice,
    setAvailable,
    position,
    setPosition: (point: import('./core/types').Point) => setPos({ layoutId: layout.id, point }),
    onEditLayout: () => {
      setView('setup');
      setSetupTab('stores');
      setDisplay((d) => ({ ...d, buildMode: true }));
    },
    display,
    setDisplay,
    mapLook,
    looks,
  };

  const listName = lists.find((l) => l.id === listId)?.name ?? 'Shopping list';
  const otherLists = lists.filter((l) => l.id !== listId);
  // Getting started: the tour moves on by itself as things get done; sharing tools wait for a first trip.
  const tourContext = { toBuy: items.filter((i) => !i.done).length, inCart: items.filter((i) => i.done).length };
  useEffect(() => {
    const next = advance(tour.step, tour.track, tourContext);
    if (next !== tour.step) setTour((s) => ({ ...s, step: next }));
  }, [tour.step, tour.track, tourContext.toBuy, tourContext.inCart]);
  const checklistContext = {
    ownStore: layouts.some((l) => l.id !== demoLayout.id),
    itemsAdded: Math.max(allItems.length, purchases.length),
    trips: purchases.length > 0 ? 1 : 0,
    placesKnown: products.filter((p) => p.locations?.[layout.id] || p.clues?.[layout.id]).length,
    inHousehold: !!household.household,
    householdAvailable: household.configured,
  };
  const sharingShown = showSharing(tour, purchases.length > 0 ? 1 : 0);
  /** Starts the tour: making a list begins on the Lists tab, shopping on Shop. */
  function beginTour(track: TourTrack) {
    setTour((s) => startTour(s, track));
    if (track === 'make') { setView('setup'); setSetupTab('lists'); } else setView('list');
  }
  /** Next on a tour card; "Start shopping" (after the list tools) goes to Shop. */
  function tourNext() {
    const step = tour.step;
    if (!step) return;
    if (step === 'done') { setTour(endTour); return; }
    const next = nextStep(step, tour.track ?? 'make');
    setTour((s) => ({ ...s, step: next }));
    if (step === 'tools') setView('list');
  }
  function focusAddBox() {
    const el = document.querySelector<HTMLInputElement>('input[aria-label="Item to add"]');
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    window.setTimeout(() => el?.focus(), 250);
  }

  return (
    <div className="app">
      {(view === 'list' || setupTab === 'stores') && (
      <header className="top">
        {view === 'list' ? (
          <>
            <div className="title">
              <div className="title-line">
                {headerChrome.listName && (
                <button
                  type="button"
                  className="list-pick-hero"
                  onClick={() => { setListOptsOpen(false); setListsOpen(true); }}
                  aria-label={`List: ${listName}. Change list`}
                >
                  <span className="list-pick-hero-name">{listName}</span>
                  <Icon name="chevron-down" className="chev" />
                </button>
                )}
                <button
                  type="button"
                  className={`list-opts-btn${listOptsOpen ? ' open' : ''}`}
                  aria-pressed={listOptsOpen}
                  aria-expanded={listOptsOpen}
                  aria-label="List options"
                  title="List options · more lists on this trip"
                  onClick={() => setListOptsOpen((v) => !v)}
                >
                  <Icon name="sliders-horizontal" />
                </button>
                <HelpButton onClick={() => setHelpOpen(true)} />
              </div>
              <div className="title-sub">
                {headerChrome.storeName && (
                <button className="store-pick quiet" onClick={openStores} aria-label={`Store: ${layout.name}. Change store`}>
                  {layout.name} <Icon name="chevron-down" className="chev" />
                </button>
                )}
                {shopItems.length > 0 && (
                  <div className="progress" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={shopItems.length} aria-valuenow={done}>
                    <span className="progress-text"><strong>{done}</strong> of {shopItems.length}</span>
                    <span className="progress-bar" aria-hidden="true"><span style={{ width: `${Math.round((done / shopItems.length) * 100)}%` }} /></span>
                  </div>
                )}
              </div>
              {listOptsOpen && (
                <div className="list-opts-menu" role="group" aria-label="List options">
                  <button
                    type="button"
                    className="menu-row"
                    onClick={() => {
                      setListOptsOpen(false);
                      setView('setup');
                      setSetupTab('stores');
                      setDisplay((d) => ({ ...d, buildMode: true }));
                    }}
                    aria-label="Edit map"
                    title="Edit the store map"
                  >
                    <Icon name="map" />
                    <span>Edit map</span>
                    <Icon name="chevron-right" className="chev" />
                  </button>
                  <p className="menu-section">Show on each row</p>
                  <DisplayToggles
                    display={display}
                    setDisplay={setDisplay}
                    show={['listCategories', 'listQty', 'listPrice', 'listLocation']}
                    offByDefault={['listPrice']}
                  />
                  <p className="menu-section">Map &amp; list look</p>
                  <div className="toggles"><MapViewToggle display={display} setDisplay={setDisplay} /></div>
                  <DisplayToggles
                    display={display}
                    setDisplay={setDisplay}
                    show={['listGroupByCategory', 'listColors', 'listIcons', 'mapColors', 'mapIcons']}
                    offByDefault={['listGroupByCategory', 'listPrice']}
                  />
                  <p className="menu-section">Share &amp; help</p>
                  {sharingShown && (
                  <button type="button" className="menu-row" onClick={() => { setListOptsOpen(false); openShare({ list: true, map: false }); }}>
                    <Icon name="share-2" /><span>Share this list</span>
                  </button>
                  )}
                  {sharingShown && household.configured && (
                    <HouseholdRow api={household} onClick={() => { setListOptsOpen(false); setHouseholdOpen(true); }} />
                  )}
                  <button type="button" className="menu-row" onClick={() => { setListOptsOpen(false); setHelpOpen(true); }}>
                    <Icon name="circle-help" /><span>Help and getting started</span>
                  </button>
                  <div className="danger-zone">
                    <p className="menu-section">Danger zone</p>
                    {confirmClearWhere ? (
                      <div className="danger-confirm">
                        <p className="small">Forget where everything on this list is at {layout.name}? Items will ask for their place again.</p>
                        <div className="row-btns">
                          <button type="button" className="btn" onClick={() => setConfirmClearWhere(false)}>Cancel</button>
                          <button
                            type="button"
                            className="btn danger-solid"
                            onClick={() => {
                              setConfirmClearWhere(false);
                              const these = shopItems.filter((i) => {
                                const p = productFor(i, catalog);
                                return !!(p?.locations?.[layout.id] || p?.clues?.[layout.id]);
                              });
                              if (!these.length) {
                                setNotice(`Nothing on the list has a place at ${layout.name}.`);
                                return;
                              }
                              clearWhere(these);
                              setListOptsOpen(false);
                              setNotice(`Forgot where ${these.length} item${these.length === 1 ? ' is' : 's are'} at ${layout.name}.`);
                            }}
                          >Forget all</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" className="link danger-link" onClick={() => setConfirmClearWhere(true)}>
                        <Icon name="trash-2" />
                        Forget where items are at this store
                      </button>
                    )}
                  </div>
                  {otherLists.length > 0 && (
                    <div className="trip-include in-header">
                      <p className="menu-section">More lists on this trip</p>
                      <p className="muted small">Show another list’s to-buy here without copying it onto “{listName}”.</p>
                      <ul className="trip-include-list">
                        {otherLists.map((l) => {
                          const on = shopWith.includes(l.id);
                          const n = listsApi.counts.get(l.id) ?? 0;
                          return (
                            <li key={l.id}>
                              <label className="also-shop">
                                <input
                                  type="checkbox"
                                  checked={on}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...shopWith.filter((x) => x !== l.id), l.id]
                                      : shopWith.filter((x) => x !== l.id);
                                    setShopWith(() => cleanShopWith(next, listId, lists));
                                  }}
                                  aria-label={`Include ${l.name} on this trip`}
                                />
                                <span>{l.name}</span>
                                <span className="muted small">{n ? `${n} to buy` : 'Empty'}</span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  <div className="menu-done">
                    <button type="button" className="btn primary" onClick={() => setListOptsOpen(false)}>Done</button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="title">
              <div className="title-line">
                {headerChrome.storeName && (
                <button className="store-pick setup-store" onClick={openStores} aria-label={`Store: ${layout.name}. Change store`}>
                  {layout.name} <Icon name="chevron-down" className="chev" />
                </button>
                )}
                <HelpButton onClick={() => setHelpOpen(true)} />
              </div>
            </div>
          </>
        )}
      </header>
      )}

      {tourCardShown && tour.step && (
        <TourCard
          step={tour.step}
          track={tour.track ?? 'make'}
          onAddNames={(names) => { quickAdd(names, 'list'); }}
          onType={focusAddBox}
          onNext={tourNext}
          onSkip={() => setTour(endTour)}
        />
      )}
      {checklistShown && (
        <ChecklistCard
          context={checklistContext}
          showAfterTrip={purchases.length > 0}
          folded={!!tour.checklistDismissed}
          onFold={() => setTour((s) => ({ ...s, checklistDismissed: true }))}
          onUnfold={() => setTour((s) => ({ ...s, checklistDismissed: false }))}
          onAction={(id) => {
            if (id === 'store') openStores();
            else if (id === 'items') focusAddBox();
            else if (id === 'household') setHouseholdOpen(true);
            else if (id === 'confirm') { setView('setup'); setSetupTab('stores'); }
          }}
        />
      )}
      {view === 'list' && (
        <ShoppingView
          key={listId}
          role="shop"
          {...shoppingProps}
        />
      )}
      {view === 'setup' && setupTab === 'items' && (
        <div className="tab-title">
          <h1>Items</h1>
          <HelpButton onClick={() => setHelpOpen(true)} />
        </div>
      )}
      {view === 'setup' && setupTab === 'lists' && (
        <ListsManageView
          onShare={(id) => openShare({ list: true, map: false, listId: id })}
          onImportItems={importItems}
          lists={listsApi}
          catalog={catalog}
          layout={layout}
          layouts={layouts}
          helpSlot={<HelpButton onClick={() => setHelpOpen(true)} />}
          focusedId={listsEditId}
          onEditId={setListsEditId}
          importOpen={importOpen}
          onImportOpen={setImportOpen}
          looks={looks}
          allItems={allItems}
          purchases={purchases}
          setListItems={(id, fn) => setAllItems((all) => updateList(all, id, fn))}
          onListIds={(id) => new Set(itemsOn(allItems, id).filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[])}
          inCartIds={new Set(allItems.filter((i) => i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[])}
          onAnyListIds={new Set(allItems.filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[])}
          quickAddTo={quickAddTo}
          undo={undo}
          snapshot={snapshotNow}
          display={display}
          setDisplay={setDisplay}
        />
      )}
      {view === 'setup' && setupTab === 'items' && (
        <ItemsView
          catalog={catalog}
          layouts={layouts}
          layout={layout}
          setProducts={setProducts}
          setCategories={setCategories}
          setLayouts={setLayouts}
          onStock={(layoutId, patches, forget) => stockPlaces(patches, forget, layoutId)}
          onAddToList={addToList}
          onList={onList}
          inCartIds={new Set(allItems.filter((i) => i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[])}
          onAnyListIds={new Set(allItems.filter((i) => !i.done).map((i) => productFor(i, catalog)?.id).filter(Boolean) as string[])}
          listItemOf={(productId) => {
            const waiting = items.find((i) => !i.done && productFor(i, catalog)?.id === productId);
            const found = waiting ?? items.find((i) => productFor(i, catalog)?.id === productId);
            return found && pricedHere(found, catalog.productById.get(productId), layout.id);
          }}
          onPatchProduct={(product, patch) => {
            const existing = items.find((i) => !i.done && (i.productId === product.id || productFor(i, catalog)?.id === product.id));
            setItems((prev) => {
              const idx = prev.findIndex((i) => !i.done && (i.productId === product.id || productFor(i, catalog)?.id === product.id));
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = { ...next[idx], ...patch };
                return next;
              }
              return [...prev, { id: newId(), name: product.name, done: false, productId: product.id, ...patch }];
            });
            if ('price' in patch) {
              if (patch.price === undefined) clearProductPrice(product.id);
              else setProductPrice(product.id, patch.price, patch.unit ?? existing?.unit);
            } else if ('unit' in patch && existing?.price !== undefined) {
              setProductPrice(product.id, existing.price, patch.unit);
            }
          }}
          listName={lists.find((l) => l.id === listId)?.name ?? 'Shopping list'}
          snapshot={snapshotNow}
          undo={undo}
          display={display}
          setDisplay={setDisplay}
          alsoOnList={alsoOnList}
          onAlsoOnList={setAlsoOnList}
          selectingItems={itemsSelecting}
          onSelectingItems={setItemsSelecting}
          managing={itemsManaging}
          onManaging={setItemsManaging}
        />
      )}
      {view === 'setup' && setupTab === 'stores' && (
        <ShoppingView
          key={`stores-${layout.id}`}
          role="stores"
          {...shoppingProps}
        />
      )}
      <AppMenu
        place={menuPlace}
        editingMap={editingMap}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        onNavigate={goTab}
        stores={layouts.map((l) => ({ id: l.id, name: l.name }))}
        storeId={layout.id}
        onPickStore={setActiveId}
        onNewStore={openStores}
        onEditMap={() => {
          setView('setup');
          setSetupTab('stores');
          setDisplay((d) => ({ ...d, buildMode: true }));
        }}
        lists={lists.map((l) => ({ id: l.id, name: l.name, count: listCounts.get(l.id) ?? 0, shared: l.shared }))}
        listId={menuListId}
        listName={lists.find((l) => l.id === menuListId)?.name ?? listName}
        onPickList={(id) => { if (menuPlace === 'lists') setListsEditId(id); else setActiveListId(id); }}
        onCreateList={(name) => {
          const id = createList(name);
          if (menuPlace === 'lists') setListsEditId(id);
          else setActiveListId(id);
        }}
        onRenameList={(name) => renameList(menuListId, name)}
        onDeleteList={() => { deleteList(menuListId); }}
        onImportList={() => { setView('setup'); setSetupTab('lists'); setImportOpen(true); }}
        canDeleteList={menuListId !== MAIN_LIST}
        tripListIds={shopWith}
        onTripLists={(ids) => setShopWith(() => cleanShopWith(ids, listId, lists))}
        display={display}
        setDisplay={setDisplay}
        onShareList={() => openShare({ list: true, map: false, listId: menuPlace === 'lists' ? menuListId : undefined })}
        onShareMap={() => openShare({ list: false, map: true })}
        householdName={household.household?.name}
        onHousehold={() => setHouseholdOpen(true)}
        alsoOnList={alsoOnList}
        onAlsoOnList={setAlsoOnList}
        selecting={itemsSelecting}
        onSelecting={setItemsSelecting}
        onManageCategories={() => { setView('setup'); setSetupTab('items'); setItemsManaging(true); }}
        onForget={() => {
          const these = shopItems.filter((i) => {
            const p = productFor(i, catalog);
            return !!(p?.locations?.[layout.id] || p?.clues?.[layout.id]);
          });
          if (!these.length) {
            setNotice(`Nothing on the list has a place at ${layout.name}.`);
            return;
          }
          clearWhere(these);
          setNotice(`Forgot where ${these.length} item${these.length === 1 ? ' is' : 's are'} at ${layout.name}.`);
        }}
        onHelp={() => setHelpOpen(true)}
      />
      {helpOpen && (
        <HelpSheet
          onTour={beginTour}
          checklist={{ folded: !!tour.checklistDismissed || !tour.started, onShow: () => setTour((s) => ({ ...s, started: true, checklistDismissed: false })) }}
          onClose={() => setHelpOpen(false)}
        />
      )}
      {introOpen && (
        <IntroSheet
          onList={() => { closeIntro(); beginTour('make'); }}
          onShopping={() => { closeIntro(); beginTour('shop'); openStores(); }}
          onPractice={() => { closeIntro(); beginTour('shop'); }}
          onClose={closeIntro}
        />
      )}
      {storesOpen && (
        <StoreSheet
          layouts={layouts}
          activeId={layout.id}
          here={here}
          locating={locating}
          listTotals={listTotals(items, catalog, layouts)}
          hasList={items.length > 0}
          onPick={(id) => setActiveId(id)}
          onNew={newStoreHere}
          onSaveHere={saveStoreHere}
          onClose={() => setStoresOpen(false)}
        />
      )}
      {householdOpen && (
        <HouseholdSheet
          api={household}
          joinCode={household.household ? undefined : joinCode}
          lists={lists}
          onSetListShared={shareList}
          onClose={() => { setHouseholdOpen(false); setJoinCode(undefined); }}
        />
      )}
      {sharingId && (() => {
        const list = lists.find((l) => l.id === sharingId);
        if (!list) return null;
        return (
          <ListShareSheet
            list={list}
            items={itemsOn(allItems, list.id)}
            layout={layout}
            catalog={catalog}
            api={household}
            onSetShared={(shared) => shareList(list.id, shared)}
            onManageHousehold={() => { setSharingId(null); setHouseholdOpen(true); }}
            onClose={() => setSharingId(null)}
          />
        );
      })()}
      {sending && (
        <ShareSheet
          listName={lists.find((l) => l.id === (sending.listId ?? listId))?.name ?? 'Shopping list'}
          items={sending.listId && sending.listId !== listId ? itemsOn(allItems, sending.listId) : items}
          layout={layout}
          catalog={catalog}
          initial={{ list: sending.list, map: sending.map }}
          note={household.household ? 'Your stores already sync with your household. A copy is for people outside it.' : undefined}
          onClose={() => setSending(null)}
        />
      )}
      {incoming && (
        <ImportSheet
          share={incoming}
          layouts={layouts}
          currentListName={lists.find((l) => l.id === listId)?.name ?? 'Shopping list'}
          onAddList={importList}
          onAddStore={importStore}
          onAddBoth={importBoth}
          onCancel={() => setIncoming(null)}
        />
      )}
      {household.status === 'outdated' && (
        <div className="toast top" role="alert">
          <span className="toast-text">This version of Aisle Wise is out of date, so changes aren’t being shared. Your changes on this phone are kept.</span>
          <button type="button" className="toast-btn" onClick={() => void reloadForUpdate()}>Update</button>
        </div>
      )}
      {household.status !== 'outdated' && notice && <div className="toast top" role="status"><span className="toast-text">{notice}</span></div>}
      {deletedStore && (
        <div className="toast" role="status">
          <span className="toast-text">Deleted “{deletedStore.name}”.</span>
          <button className="toast-btn" onClick={() => { undo(deletedStore.snapshot); setActiveId(deletedStore.id); setDeletedStore(undefined); }}>Undo</button>
          <button className="icon" onClick={() => setDeletedStore(undefined)} aria-label="Dismiss"><Icon name="x" /></button>
        </div>
      )}
    </div>
  );
}

/**
 * The previous version kept taught locations in a separate table keyed by
 * item name. Move them onto master-list items once, then drop the table.
 */
function useMoveOldLocationsIntoProducts(setProducts: (fn: (prev: Product[]) => Product[]) => void) {
  useEffect(() => {
    let old: Record<string, Record<string, string>> | null = null;
    try {
      old = JSON.parse(localStorage.getItem('aw.learned.v2') ?? 'null');
    } catch {
      return;
    }
    if (!old) return;
    setProducts((prev) => {
      const next = [...prev];
      for (const [layoutId, byName] of Object.entries(old!)) {
        for (const [name, spot] of Object.entries(byName)) {
          let i = next.findIndex((p) => normalize(p.name) === name);
          if (i < 0) {
            next.push({ id: `p-${newId()}`, name: capitalize(name) });
            i = next.length - 1;
          }
          next[i] = { ...next[i], locations: { ...next[i].locations, [layoutId]: spot } };
        }
      }
      return next;
    });
    try {
      localStorage.removeItem('aw.learned.v2');
    } catch {
      // ignore
    }
  }, [setProducts]);
}
