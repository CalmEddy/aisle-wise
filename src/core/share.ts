import { Catalog, normalize } from './catalog';
import { guessCategory } from './guess';
import { newCategoryId, OLD_NAMES, OLD_TO_NEW, seedItemNamed } from './recategorize';
import { aislesToShelves } from './migrate';
import { listOf, withListId } from './lists';
import { MAIN_LIST, type Category, type ListItem, type Product, type StoreLayout, type Clue, type StorePrice } from './types';

/**
 * Sharing without a server: everything needed is packed into the link
 * itself (JSON → deflate → base64url, after `#share=`). The part after `#`
 * never leaves the phone when the link is opened, so nothing is uploaded.
 */

export interface SharedItem {
  name: string;
  /** Category name (ids can differ between phones). */
  category?: string;
  /** Spot key in the shared store. */
  at?: string;
  /** Where it is in plain words ("aisle 7, left") in the shared store. */
  clue?: Clue;
  notAvailable?: true;
  /** Latest known price at the shared store. */
  price?: StorePrice;
  /** How many, and a note (list shares). */
  qty?: number;
  note?: string;
}

export interface ListShare {
  v: 1;
  kind: 'list';
  items: SharedItem[];
}

export interface StoreShare {
  v: 1;
  kind: 'store';
  layout: StoreLayout;
  categories: Category[];
  items: SharedItem[];
}

/** List + store in one link (nested so applyListShare / applyStoreShare reuse). */
export interface BothShare {
  v: 1;
  kind: 'both';
  list: ListShare;
  store: StoreShare;
}

export type Share = ListShare | StoreShare | BothShare;

const newId = () => Math.random().toString(36).slice(2, 10);

// ---------------------------------------------------------------------------
// Building

export function buildListShare(items: ListItem[], catalog: Catalog): ListShare {
  return {
    v: 1,
    kind: 'list',
    items: items.filter((i) => !i.done).map((i) => {
      const p = (i.productId && catalog.productById.get(i.productId)) || catalog.exact(i.name);
      const category = p?.categoryId ? catalog.categoryById.get(p.categoryId)?.name : undefined;
      return { name: p?.name ?? i.name, ...(category && { category }), ...(i.qty && i.qty > 1 && { qty: i.qty }), ...(i.note && { note: i.note }) };
    }),
  };
}

export function buildStoreShare(layout: StoreLayout, catalog: Catalog): StoreShare {
  const items: SharedItem[] = [];
  for (const p of catalog.products) {
    const at = p.locations?.[layout.id];
    const clue = p.clues?.[layout.id];
    const price = p.prices?.[layout.id];
    const notAvailable = p.notAt?.includes(layout.id);
    if (!at && !clue && !price && !notAvailable) continue;
    const category = p.categoryId ? catalog.categoryById.get(p.categoryId)?.name : undefined;
    items.push({
      name: p.name,
      ...(category && { category }),
      ...(at && { at }),
      ...(clue && { clue }),
      ...(price && { price }),
      ...(notAvailable && { notAvailable: true as const }),
    });
  }
  const used = new Set(layout.places.flatMap((p) => p.categories));
  // Notes are the shopper's own: not part of a shared store.
  const { notes: _notes, ...shared } = layout;
  return { v: 1, kind: 'store', layout: shared, categories: catalog.categories.filter((c) => used.has(c.id)), items };
}

/** One link with both the shopping list and the store map. */
export function buildBothShare(items: ListItem[], layout: StoreLayout, catalog: Catalog): BothShare {
  return {
    v: 1,
    kind: 'both',
    list: buildListShare(items, catalog),
    store: buildStoreShare(layout, catalog),
  };
}

/**
 * Builds the share for the chooser: list only, map only, or both.
 * At least one of `includeList` / `includeMap` must be true.
 */
export function buildShare(opts: {
  includeList: boolean;
  includeMap: boolean;
  items: ListItem[];
  layout: StoreLayout;
  catalog: Catalog;
}): Share {
  const { includeList, includeMap, items, layout, catalog } = opts;
  if (includeList && includeMap) return buildBothShare(items, layout, catalog);
  if (includeMap) return buildStoreShare(layout, catalog);
  return buildListShare(items, catalog);
}

// ---------------------------------------------------------------------------
// Encoding

export async function encodeShare(share: Share): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(share));
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const packed = new Uint8Array(await new Response(stream).arrayBuffer());
  let bin = '';
  for (let i = 0; i < packed.length; i += 0x8000) bin += String.fromCharCode(...packed.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function decodeShare(text: string): Promise<Share> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const share = JSON.parse(await new Response(stream).text());
  if (!isShare(share)) throw new Error('Not an Aisle Wise share');
  return share;
}

export async function shareUrl(share: Share, base: string): Promise<string> {
  return `${base}#share=${await encodeShare(share)}`;
}

/** The share in a URL hash, if any. */
export function shareFromHash(hash: string): string | undefined {
  const m = /^#share=([A-Za-z0-9_-]+)$/.exec(hash);
  return m?.[1];
}

function isListShare(x: unknown): x is ListShare {
  const s = x as ListShare;
  return !!s && s.v === 1 && s.kind === 'list' && Array.isArray(s.items) && s.items.every((i) => typeof i?.name === 'string');
}

function isStoreShare(x: unknown): x is StoreShare {
  const s = x as StoreShare;
  if (!s || s.v !== 1 || s.kind !== 'store' || !Array.isArray(s.items) || !s.items.every((i) => typeof i?.name === 'string')) return false;
  const l = s.layout;
  return !!l && typeof l.name === 'string' && Array.isArray(l.places) && Array.isArray(s.categories)
    && Number.isFinite(l.width) && Number.isFinite(l.height) && !!l.entrance && !!l.checkout;
}

function isShare(x: unknown): x is Share {
  if (isListShare(x) || isStoreShare(x)) return true;
  const s = x as BothShare;
  return !!s && s.v === 1 && s.kind === 'both' && isListShare(s.list) && isStoreShare(s.store);
}

/**
 * Applies a combined list+store share: store first, then list onto `targetListId`.
 */
export function applyBothShare(
  share: BothShare,
  data: Data,
  targetListId = MAIN_LIST,
  replaceId?: string,
): Data & { layoutId: string; added: number; skipped: number } {
  const withStore = applyStoreShare(share.store, data, replaceId);
  const withList = applyListShare(share.list, withStore, targetListId);
  return { ...withList, layoutId: withStore.layoutId };
}

// ---------------------------------------------------------------------------
// Importing

export interface Data {
  items: ListItem[];
  products: Product[];
  categories: Category[];
  layouts: StoreLayout[];
}

/** Finds (or creates) the local category for a shared one: same id, then same name. */
function categoryFor(name: string | undefined, id: string | undefined, cats: Category[], look?: Pick<Category, 'color' | 'icon'>): string | undefined {
  if (id && cats.some((c) => c.id === id)) return id;
  if (!name) return undefined;
  const byName = cats.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (byName) return byName.id;
  // Shared from a phone still on the first categories ("Dairy"): the one it became here.
  const old = OLD_NAMES[name.trim().toLowerCase()] ?? (id && OLD_TO_NEW[id] ? id : undefined);
  if (old && cats.some((c) => c.id === newCategoryId(old))) return newCategoryId(old);
  const created: Category = { id: id ?? `c-${newId()}`, name, ...(look?.color && { color: look.color }), ...(look?.icon && { icon: look.icon }) };
  cats.push(created);
  return created.id;
}

/** Finds (or creates) the local product for a shared item. */
function productForShared(item: SharedItem, products: Product[], cats: Category[]): Product {
  const key = normalize(item.name);
  const existing = products.find((p) => normalize(p.name) === key);
  if (existing) return existing;
  // A starter item here has its own category (finer than what the sender's phone may have said).
  // Else by its wording ("mini cucumbers" → Vegetables, "can of tomatoes" → Canned Tomatoes), else the sender's category.
  const guessed = guessCategory(item.name, new Catalog(products, cats))?.categoryId;
  const known = seedItemNamed(item.name)?.categoryId ?? (guessed && cats.some((c) => c.id === guessed) ? guessed : undefined);
  const created: Product = { id: `p-${newId()}`, name: item.name, categoryId: known ?? categoryFor(item.category, undefined, cats) };
  products.push(created);
  return created;
}

/**
 * Adds shared list items onto `targetListId` (defaults to the main list),
 * skipping ones already waiting on that list. Pass every list's items in
 * `data.items` so other lists are left alone.
 */
export function applyListShare(share: ListShare, data: Data, targetListId = MAIN_LIST): Data & { added: number; skipped: number } {
  const categories = [...data.categories];
  const products = [...data.products];
  const items = [...data.items];
  const catalog = new Catalog(data.products, data.categories);
  let added = 0;
  let skipped = 0;
  for (const shared of share.items) {
    const product = productForShared(shared, products, categories);
    const onList = items.some((i) => listOf(i) === targetListId && !i.done && (i.productId === product.id || (catalog.exact(i.name)?.id ?? '') === product.id
      || normalize(i.name) === normalize(product.name)));
    if (onList) {
      skipped++;
      continue;
    }
    items.push(withListId({
      id: newId(), name: product.name, done: false, productId: product.id,
      ...(typeof shared.qty === 'number' && shared.qty > 1 && { qty: Math.min(99, Math.round(shared.qty)) }),
      ...(typeof shared.note === 'string' && shared.note && { note: shared.note.slice(0, 200) }),
    }, targetListId));
    added++;
  }
  return { ...data, items, products, categories, added, skipped };
}

/**
 * Adds names to the master list (the catalog) without putting them on any
 * shopping list, so autocomplete and aisle placement know them. Names the
 * app already has are left alone.
 */
export function addToMasterList(names: string[], data: Data): Data & { added: number } {
  const categories = [...data.categories];
  const products = [...data.products];
  const before = products.length;
  for (const name of names) productForShared({ name }, products, categories);
  return { ...data, products, categories, added: products.length - before };
}

/**
 * Adds a shared store. `replaceId` updates that local store instead of
 * adding a new one. Item places and "not sold here" settings come along.
 */
export function applyStoreShare(share: StoreShare, data: Data, replaceId?: string): Data & { layoutId: string } {
  const categories = [...data.categories];
  // Shared category id → local category id.
  const catMap = new Map(share.categories.map((c) => [c.id, categoryFor(c.name, c.id, categories, c)!]));
  // Keep the sender's id when we can, so a later share of the same store is recognised.
  const layoutId = replaceId ?? (data.layouts.some((l) => l.id === share.layout.id) ? `l-${newId()}` : share.layout.id);
  const names = new Set(data.layouts.filter((l) => l.id !== replaceId).map((l) => l.name));
  let name = share.layout.name;
  if (!replaceId && names.has(name)) name = `${name} (shared)`;

  // Links made before shelves existed may still have aisles.
  const { layout: shared, remap: fromAisles } = aislesToShelves(share.layout);
  const layout: StoreLayout = {
    ...shared,
    id: layoutId,
    name,
    places: shared.places.map((p) => ({
      ...p,
      categories: p.categories.map((c) => catMap.get(c) ?? c).filter((c) => categories.some((x) => x.id === c)),
    })),
  };
  const remapKey = (raw: string) => {
    const key = fromAisles(raw);
    if (key.includes('@')) return key;
    const [placeId, cat] = key.split(':');
    return cat ? `${placeId}:${catMap.get(cat) ?? cat}` : placeId;
  };

  const products = data.products.map((p) => {
    if (!replaceId) return p;
    // Updating a store: the shared copy's item locations replace ours.
    const locations = { ...p.locations };
    delete locations[replaceId];
    const clues = { ...p.clues };
    delete clues[replaceId];
    const prices = { ...p.prices };
    delete prices[replaceId];
    return { ...p, locations, clues, prices, notAt: p.notAt?.filter((id) => id !== replaceId) };
  });
  for (const shared of share.items) {
    const product = productForShared(shared, products, categories);
    const i = products.indexOf(product);
    const sharedPrice = shared.price && Number.isFinite(shared.price.amount) && shared.price.amount >= 0
      ? {
          amount: Math.round(shared.price.amount * 100) / 100,
          at: typeof shared.price.at === 'string' ? shared.price.at : new Date().toISOString(),
          ...(shared.price.unit && shared.price.unit !== 'each' ? { unit: shared.price.unit } : {}),
        }
      : undefined;
    products[i] = {
      ...product,
      locations: shared.at ? { ...product.locations, [layoutId]: remapKey(shared.at) } : product.locations,
      clues: shared.clue ? { ...product.clues, [layoutId]: shared.clue } : product.clues,
      prices: sharedPrice ? { ...product.prices, [layoutId]: sharedPrice } : product.prices,
      notAt: shared.notAvailable ? [...(product.notAt ?? []).filter((id) => id !== layoutId), layoutId] : product.notAt,
    };
  }

  const layouts = replaceId
    ? data.layouts.map((l) => (l.id === replaceId ? layout : l))
    : [...data.layouts, layout];
  return { ...data, layouts, products, categories, layoutId };
}
