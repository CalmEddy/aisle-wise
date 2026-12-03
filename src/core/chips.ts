import { parentOf, topOf } from './taxonomy';
import type { Category, Temp } from './types';

/**
 * Chips for naming a part of the store: tap "Produce" or "Snacks & Candy" instead of typing a
 * label and then finding the category in a list. One tap gives the label, what it stocks, and
 * whether it's a fridge or freezer, so the colour, icon and routing follow.
 */

export interface ChipChoice {
  /** Stable key ("cat:snacks"). */
  key: string;
  /** What the part is called on the map. */
  label: string;
  /** Category ids it stocks. */
  categories: string[];
  /** Fridge or freezer, when the kind says so. */
  temp?: Temp;
  icon?: string;
  /** CSS colour of the kind. */
  color?: string;
  kind: 'category';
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
 * The chips: one for each top-level category, in store order (Produce, Bakery & Bread, Deli, Meat & Seafood, Dairy &
 * Eggs, Cheese… Snacks, Pasta, Household…). Subcategories are reached through "More…" or the subcategory chips.
 */
export function chipChoices(categories: readonly Category[], looks: ReadonlyMap<string, Look>): ChipChoice[] {
  return categories
    .filter((c) => !c.parent)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
    .map((c) => choiceForCategory(c, looks));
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

/** The categories most people stock first, for a store with no list to go by. */
export const COMMON_CATEGORY_IDS = ['produce', 'dairy_eggs', 'meat_seafood', 'bakery_bread', 'frozen', 'snacks'] as const;

/**
 * The chips to start stocking a blank store with: the kinds of things on the lists (all of them), most first, with how
 * many items each has. Without anything on a list that has a kind, the six most common ones.
 */
export function startChips(
  kinds: readonly (string | undefined)[],
  categories: readonly Category[],
  looks: ReadonlyMap<string, Look>,
): { choices: ChipChoice[]; counts: Map<string, number>; fromList: boolean } {
  const all = chipChoices(categories, looks).filter((c) => c.categories.length > 0);
  const counts = new Map<string, number>();
  for (const kind of kinds) {
    if (!kind) continue;
    const key = `cat:${topOf(kind)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const fromList = all.filter((c) => counts.has(c.key)).sort((a, b) => counts.get(b.key)! - counts.get(a.key)!);
  if (fromList.length) return { choices: fromList, counts, fromList: true };
  const common = COMMON_CATEGORY_IDS.flatMap((id) => all.filter((c) => c.key === `cat:${id}`));
  return { choices: common, counts: new Map(), fromList: false };
}
