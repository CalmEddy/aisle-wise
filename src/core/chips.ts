import { DEPTS } from './clues';
import { parentOf, topOf } from './taxonomy';
import type { Category, Temp } from './types';

/**
 * Chips for naming a part of the store: tap "Produce" or "Snacks & Candy" instead of typing a
 * label and then finding the category in a list. One tap gives the label, what it stocks, and
 * whether it's a fridge or freezer, so the colour, icon and routing follow.
 */

export interface ChipChoice {
  /** Stable key ("dept:produce", "cat:snacks"). */
  key: string;
  /** What the part is called on the map. */
  label: string;
  /** Category ids it stocks (a department can stock more than one). */
  categories: string[];
  /** Fridge or freezer, when the kind says so. */
  temp?: Temp;
  icon?: string;
  /** CSS colour of the kind. */
  color?: string;
  kind: 'dept' | 'category';
}

/** Cold or not, from what's stocked. */
export function tempFor(categoryIds: string[]): Temp | undefined {
  const tops = categoryIds.map((id) => topOf(id));
  if (tops.includes('frozen')) return 'frozen';
  if (tops.some((t) => t === 'dairy_eggs' || t === 'cheese')) return 'chilled';
  return undefined;
}

type Look = { color?: string; icon?: string };

/** A chip for a single category (any level): used by "More…". */
export function choiceForCategory(cat: Category, looks: ReadonlyMap<string, Look>): ChipChoice {
  const look = looks.get(cat.id) ?? looks.get(cat.parent ?? parentOf(cat.id) ?? '');
  return { key: `cat:${cat.id}`, label: cat.name, categories: [cat.id], temp: tempFor([cat.id]), icon: cat.icon ?? look?.icon, color: look?.color, kind: 'category' };
}

/**
 * The chips: the departments (Produce, Bakery, Meat, Dairy, Floral…), then the top-level
 * categories no department already covers (Snacks, Pasta, Household…).
 */
export function chipChoices(categories: readonly Category[], looks: ReadonlyMap<string, Look>): ChipChoice[] {
  const covered = new Set(DEPTS.flatMap((d) => d.categories));
  const depts: ChipChoice[] = DEPTS.map((d) => ({
    key: `dept:${d.id}`,
    label: d.name,
    categories: [...d.categories],
    temp: tempFor(d.categories),
    icon: d.icon,
    color: looks.get(d.categories[0] ?? '')?.color,
    kind: 'dept' as const,
  }));
  const tops = categories
    .filter((c) => !c.parent && !covered.has(c.id))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((c) => choiceForCategory(c, looks));
  return [...depts, ...tops];
}
