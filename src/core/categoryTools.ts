import { normalize, type Catalog } from './catalog';
import { PALETTE, categoryLook } from './categories';
import { guessCategory } from './guess';
import type { Category, Product } from './types';

const newId = () => Math.random().toString(36).slice(2, 10);

/**
 * A new category. A top-level one takes the first colour nobody uses yet; a
 * subcategory has no colour of its own (it shows its category's).
 */
export function newCategory(existing: readonly Category[], name: string, parent?: string): Category {
  const id = `c-${newId()}`;
  const clean = name.trim().replace(/\s+/g, ' ');
  if (parent) return { id, name: clean, parent };
  const used = new Set(existing.map((c, i) => categoryLook(c, i).color));
  const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[existing.length % PALETTE.length];
  return { id, name: clean, color, icon: '🛒' };
}

/** A pasted outline: unindented lines are categories, indented lines are subcategories of the line above. */
export interface OutlineLine { name: string; /** The top-level line it sits under. */ under?: string }

export function parseOutline(text: string): OutlineLine[] {
  const out: OutlineLine[] = [];
  let top: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const name = raw.replace(/^[\s\-*•·]+/, '').trim().replace(/\s+/g, ' ');
    if (!name) continue;
    const indented = /^(\s{2,}|\t)/.test(raw) || /^\s+[-*•·]/.test(raw);
    if (indented && top) out.push({ name, under: top });
    else {
      top = name;
      out.push({ name });
    }
  }
  return out;
}

/**
 * Adds an outline to the categories: names already there (same parent) are
 * reused, so pasting the same list twice changes nothing.
 */
export function addOutline(existing: readonly Category[], text: string): { categories: Category[]; added: number } {
  const parsed = parseOutline(text);
  const next = [...existing];
  let added = 0;
  const find = (name: string, parent?: string) =>
    next.find((c) => normalize(c.name) === normalize(name) && (c.parent ?? undefined) === parent);
  for (const line of parsed) {
    let parentId: string | undefined;
    if (line.under) {
      const top = find(line.under, undefined);
      parentId = top?.id;
    }
    if (find(line.name, parentId)) continue;
    next.push(newCategory(next, line.name, parentId));
    added++;
  }
  return { categories: next, added };
}

/**
 * Categories to offer for one item, best first: the guess from its name, then
 * the ones other items sit in most. Only real categories, at most `limit`.
 */
export function suggestCategories(
  product: Pick<Product, 'name'> | undefined,
  catalog: Catalog,
  limit = 12,
): { ids: string[]; guess?: string } {
  const counts = new Map<string, number>();
  for (const p of catalog.products) {
    if (p.categoryId && catalog.categoryById.has(p.categoryId)) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  }
  const guess = product ? guessCategory(product.name, catalog)?.categoryId : undefined;
  const real = guess && catalog.categoryById.has(guess) ? guess : undefined;
  const popular = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (catalog.categoryById.get(a[0])!.name).localeCompare(catalog.categoryById.get(b[0])!.name))
    .map(([id]) => id)
    .filter((id) => id !== real);
  return { ids: [...(real ? [real] : []), ...popular].slice(0, limit), guess: real };
}
