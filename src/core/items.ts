import { normalize, type Catalog } from './catalog';
import { guessCategory } from './guess';
import { locateProduct } from './locate';
import type { ItemUnit, ListItem, Product, StoreLayout } from './types';
import { ITEM_UNITS } from './types';

const newId = () => Math.random().toString(36).slice(2, 10);
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Typed names (comma-separated) for the master list: names already there are
 * returned as `existing`; the rest become new items with the category of a
 * similar item ("oat milk" → Milk's category), if there is one.
 */
export function quickAddItems(text: string, catalog: Catalog): { created: Product[]; existing: Product[] } {
  const created: Product[] = [];
  const existing: Product[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(',')) {
    const name = raw.trim().replace(/\s+/g, ' ');
    const key = normalize(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const found = catalog.exact(name);
    if (found) {
      existing.push(found);
      continue;
    }
    const guess = guessCategory(name, catalog)?.categoryId;
    created.push({
      id: `p-${newId()}`,
      name: capitalize(name),
      ...(guess && catalog.categoryById.has(guess) && { categoryId: guess }),
    });
  }
  return { created, existing };
}

/** Words for amounts that aren't a count ("2 lb ground beef" is a 2 lb note, not two of them). */
const UNITS = /^(lbs?|pounds?|kg|kilos?|g|grams?|oz|ounces?|l|litres?|liters?|ml|gal|gallons?|pints?|quarts?|qt|dozen|doz|packs?|packets?|bags?|box(es)?|cans?|tins?|jars?|bottles?|bunch(es)?|heads?|loaf|loaves|cartons?|tubs?|rolls?|slices?|cups?)\b\.?\s+(of\s+)?/i;

/**
 * Splits an amount and a note off a typed name: "2 milk", "milk x2" and
 * "2x milk" are two of Milk; "2 lb ground beef" is Ground beef with the
 * note "2 lb"; "bread (wholemeal)" is Bread with the note "wholemeal".
 */
export function parseAmount(raw: string): { name: string; qty?: number; note?: string } {
  let name = raw.trim().replace(/\s+/g, ' ');
  const notes: string[] = [];
  const paren = name.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (paren && paren[1]) {
    name = paren[1];
    if (paren[2].trim()) notes.push(paren[2].trim());
  }
  let qty: number | undefined;
  const lead = name.match(/^(\d{1,3}(?:\.\d+)?)\s*(?:x|×)?\s+(.+)$/i) ?? name.match(/^(\d{1,2})\s*(?:x|×)(\S.*)$/i);
  const trail = name.match(/^(.+?)\s*(?:x|×)\s*(\d{1,2})$/i);
  if (lead) {
    const unit = lead[2].match(UNITS);
    if (unit && lead[2].length > unit[0].length) {
      notes.unshift(`${lead[1]} ${unit[0].trim().replace(/\s+of$/i, '')}`);
      name = lead[2].slice(unit[0].length);
    } else if (Number.isInteger(Number(lead[1]))) {
      qty = Number(lead[1]);
      name = lead[2];
    }
  } else if (trail) {
    qty = Number(trail[2]);
    name = trail[1];
  }
  const note = notes.join(', ');
  return { name: name.trim(), ...(qty && qty > 1 && { qty }), ...(note && { note }) };
}

/** A typed name with its amount and note put back ("2 Milk (the big one)"). */
export function withAmount(name: string, a: { qty?: number; note?: string }): string {
  return `${a.qty && a.qty > 1 ? `${a.qty} ` : ''}${name}${a.note ? ` (${a.note})` : ''}`;
}

/** An amount and note for showing next to a name ("×2 · the big tub"). */
export function amountText(a: { qty?: number; note?: string }): string {
  return [a.qty && a.qty > 1 ? `×${a.qty}` : '', a.note ?? ''].filter(Boolean).join(' · ');
}

/** Short label for a pack unit ("box", "each"). */
export function unitLabel(unit?: ItemUnit): string | undefined {
  if (!unit || unit === 'each') return undefined;
  return ITEM_UNITS.find((u) => u.id === unit)?.label.toLowerCase() ?? unit;
}

/** Format a stored price for the list ("$3.49"). */
export function formatPrice(price?: number): string | undefined {
  if (price === undefined || !Number.isFinite(price) || price < 0) return undefined;
  return price.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

/**
 * Qty, unit and price for a row ("×2 box · $6.98").
 * Qty of 1 is omitted unless a non-each unit or price is set.
 * Viewed prices are line totals (unit price × quantity) unless `lineTotal: false`.
 */
export function qtyUnitPriceText(
  item: Pick<ListItem, 'qty' | 'unit' | 'price'>,
  opts?: {
    /** Include ×N (default true). Off when a qty stepper is already shown. */
    qty?: boolean;
    /** Include price (default true). Off when the prices display toggle is off. */
    price?: boolean;
    /** Multiply unit price by qty for the displayed amount (default true). */
    lineTotal?: boolean;
  },
): string {
  const u = unitLabel(item.unit);
  const includePrice = opts?.price !== false;
  const qty = item.qty && item.qty > 1 ? item.qty : 1;
  const amount = includePrice && item.price !== undefined
    ? (opts?.lineTotal === false ? item.price : item.price * qty)
    : undefined;
  const p = formatPrice(amount);
  const includeQty = opts?.qty !== false;
  const needQty = includeQty && ((item.qty && item.qty > 1) || !!u || p !== undefined);
  const qtyBit = needQty ? `×${item.qty && item.qty > 1 ? item.qty : 1}${u ? ` ${u}` : ''}` : (!includeQty && u ? u : '');
  return [qtyBit, p].filter(Boolean).join(' · ');
}

/** Parse a typed price ("3.49", "$3.49", "3,49") into a number, or undefined if cleared/invalid. */
export function parsePrice(raw: string): number | undefined {
  const t = raw.trim().replace(/[^0-9.,]/g, '').replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : undefined;
}

/** Quick views of the master list. */
export type ItemFilter = 'all' | 'place' | 'nocat' | 'list' | 'notsold';

/** Whether an item shows under a quick view, for the current store. */
export function itemMatches(p: Product, filter: ItemFilter, layout: StoreLayout, catalog: Catalog, onList: Set<string>): boolean {
  switch (filter) {
    case 'all': return true;
    case 'place': { const k = locateProduct(p, layout, catalog).kind; return k === 'unknown' || k === 'guess'; }
    case 'nocat': return !p.categoryId || !catalog.categoryById.has(p.categoryId);
    case 'list': return onList.has(p.id);
    case 'notsold': return !!p.notAt?.includes(layout.id);
  }
}

/** How far (px) a row must be swiped before letting go triggers its action. */
export const SWIPE_TRIGGER = 72;
/** How wide the buttons revealed by a left swipe are (px). */
export const SWIPE_REVEAL = 168;

/**
 * Whether a finger movement is a sideways swipe (decided once it has moved
 * 10px): only if it went more sideways than up/down, so scrolling still works.
 */
export function swipeDirection(dx: number, dy: number): 'swipe' | 'scroll' | 'undecided' {
  if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return 'undecided';
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'swipe' : 'scroll';
}

/** What letting go of a swipe does: right → add to list; left → show the buttons; short → nothing. */
export function swipeRelease(offset: number): 'right' | 'reveal' | 'none' {
  if (offset >= SWIPE_TRIGGER) return 'right';
  if (offset <= -SWIPE_TRIGGER / 2) return 'reveal';
  return 'none';
}

/**
 * Typing a price the way a till does: the point is assumed two places from the end, so 1 → 0.01, 11 → 0.11, 111 → 1.11.
 * `raw` is whatever the box holds after a key; only its digits count. Empty when there are none (or only zeros).
 */
export function centsText(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '').slice(0, 8);
  if (!digits) return '';
  return (Number(digits) / 100).toFixed(2);
}

/** A price typed with its own point ("12.5", "3."): digits and one point, two places after it at most. */
export function literalText(raw: string): string {
  const t = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const i = t.indexOf('.');
  if (i < 0) return t.replace(/^0+(?=\d)/, '').slice(0, 7);
  return `${t.slice(0, i).replace(/^0+(?=\d)/, '').slice(0, 7) || '0'}.${t.slice(i + 1).replace(/\./g, '').slice(0, 2)}`;
}
