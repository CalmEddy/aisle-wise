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

/** Whether a chip is "on" for a part that stocks these categories (all of the chip's categories are there). */
export function chipSelected(choice: ChipChoice, ids: readonly string[]): boolean {
  return choice.categories.length > 0 && choice.categories.every((c) => ids.includes(c));
}

/**
 * Tapping a chip while saying what's on a shelf: turns it on (adds its categories at the end, and says if
 * it's cold) or off (takes its categories away).
 */
export function toggleChip(ids: readonly string[], choice: ChipChoice): { ids: string[]; temp?: Temp } {
  if (chipSelected(choice, ids)) return { ids: ids.filter((id) => !choice.categories.includes(id)) };
  return { ids: [...ids, ...choice.categories.filter((c) => !ids.includes(c))], ...(choice.temp && { temp: choice.temp }) };
}

/**
 * What's stocked that no chip covers (a subcategory added with More…), as chips of their own so
 * they can be taken off again.
 */
export function extraChoices(
  ids: readonly string[],
  choices: readonly ChipChoice[],
  categories: readonly Category[],
  looks: ReadonlyMap<string, Look>,
): ChipChoice[] {
  const covered = new Set(choices.flatMap((c) => c.categories));
  return ids
    .filter((id) => !covered.has(id))
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is Category => !!c)
    .map((c) => choiceForCategory(c, looks));
}

/** The one category a chip stands for when only one fits (the aisle brush): its first, or none for Floral. */
export const firstCategory = (choice: ChipChoice): string | undefined => choice.categories[0];

/** Chips whose kind is already on the map (a part stocks all of it, or is named for it), so the tray can show what's missing. */
export function placedKeys(
  places: readonly { label: string; categories: readonly string[]; own?: readonly string[] }[],
  choices: readonly ChipChoice[],
): Set<string> {
  const out = new Set<string>();
  for (const c of choices) {
    const named = places.some((p) => p.label.trim().toLowerCase() === c.label.trim().toLowerCase());
    const stocked = c.categories.length > 0 && places.some((p) => c.categories.every((id) => (p.own ?? p.categories).includes(id)));
    if (named || stocked) out.add(c.key);
  }
  return out;
}
