import { exactKey, runsAlongX } from './geometry';
import { patchFor, type StockPatch } from './stock';
import type { ParentFn } from './taxonomy';
import type { Place, StoreLayout } from './types';

/**
 * The Section Editor's model. A place's stack of categories (set by hand, in order along it) is shown as sections:
 * consecutive entries of one top category make one section, named for the category, with the subcategories as chips.
 * Chips describe a section, they never limit it: an item of any kind can be saved on any section, and one that
 * doesn't belong is shown as a chip of its own, tagged with what it is.
 */

/** One section as the editor draws it. */
export interface Group {
  /** The top category it is named for. */
  top: string;
  /** The entries of the stack it stands for, in order. */
  ids: string[];
  /** The whole category is stocked (the stack has the category itself), so there are no chips. */
  all: boolean;
  /** Here only while items are saved on it (put there by an item); not pinned to the shelf by hand. */
  auto?: boolean;
}

/** Whether an item of `categoryId` belongs in a section: its category (or its parent) is what the section is named for. */
export const fits = (g: Pick<Group, 'top'>, categoryId: string | undefined, parent: ParentFn): boolean =>
  !!categoryId && (parent(categoryId) ?? categoryId) === g.top;

/** The tops of the sections that are there only while they hold items. */
export const autoOf = (groups: readonly Group[]): string[] => groups.filter((g) => g.auto).map((g) => g.top);

/** The chips under a section: the subcategories listed (none when it stocks the whole category). */
export const chipsOf = (g: Group): string[] => (g.all ? [] : g.ids.filter((id) => id !== g.top));

/** Groups a stack into sections: consecutive entries of the same top category go together. */
export function groupStack(stack: readonly string[], parent: ParentFn, auto: readonly string[] = []): Group[] {
  const out: Group[] = [];
  for (const id of stack) {
    const top = parent(id) ?? id;
    const last = out[out.length - 1];
    if (last && last.top === top) {
      if (!last.ids.includes(id)) last.ids.push(id);
      if (id === top) last.all = true;
    } else out.push({ top, ids: [id], all: id === top, ...(auto.includes(top) && { auto: true }) });
  }
  return out;
}

/** The stack a set of sections stands for. */
export const stackOf = (groups: readonly Group[]): string[] => groups.flatMap((g) => g.ids);

/** What is picked up: categories from the tray (a department can be several), one subcategory, a section, or a list item. */
export type Source =
  | { kind: 'cat'; ids: string[] }
  | { kind: 'sub'; id: string }
  | { kind: 'section'; index: number }
  | { kind: 'item'; itemId: string; categoryId?: string };

/** Where it is let go: in a gap between sections, or on a section (its outer edges count as the gap beside it). */
export type Target =
  | { type: 'gap'; index: number }
  | { type: 'sec'; index: number; zone: 'left' | 'right'; edge: boolean };

/** What dropping would do. `groups` is the result; `saveOn` the section an item is saved on, in the result. */
export type Plan =
  | { ok: false; text: string }
  | { ok: true; op: 'insert' | 'chip' | 'move' | 'save' | 'insertSave' | 'pin'; text: string; groups: Group[]; /** Where to draw the marker: a gap, or a section. */ gap?: number; section?: number; saveOn?: number };

const clone = (gs: readonly Group[]): Group[] => gs.map((g) => ({ ...g, ids: [...g.ids] }));

/** The section (index) and gap where a target points. */
function gapOf(t: Target): number | undefined {
  if (t.type === 'gap') return t.index;
  return t.edge ? (t.zone === 'left' ? t.index : t.index + 1) : undefined;
}

/**
 * What dropping `src` at `t` does. Never replaces a section, and never refuses an item: stores shelve things out of
 * place, so any item can go on any section.
 */
export function planDrop(
  groups: readonly Group[],
  src: Source,
  t: Target,
  parent: ParentFn,
  names: (id: string) => string,
  itemName?: string,
): Plan {
  const gs = clone(groups);
  const nm = (g?: Group) => (g ? names(g.top) : '');
  /** "between A and B", "at the start", "after A". */
  const where = (at: number) => {
    const before = gs[at - 1];
    const after = gs[at];
    return before && after ? ` between ${nm(before)} and ${nm(after)}` : after ? ' at the start' : before ? ` after ${nm(before)}` : '';
  };

  if (src.kind === 'section') {
    const from = src.index;
    const g = gs[from];
    if (!g) return { ok: false, text: '' };
    const at = gapOf(t) ?? (t.type === 'sec' ? (t.zone === 'left' ? t.index : t.index + 1) : 0);
    if (t.type === 'sec' && t.index === from) return { ok: false, text: 'Drop it between other sections to move it.' };
    if (at === from || at === from + 1) return { ok: false, text: 'It is already there.' };
    const place = where(at);
    const [moved] = gs.splice(from, 1);
    gs.splice(at > from ? at - 1 : at, 0, moved);
    return { ok: true, op: 'move', groups: gs, gap: at, text: `Move ${names(g.top)}${place}.` };
  }

  if (src.kind === 'item') {
    const kind = src.categoryId;
    const top = kind ? parent(kind) ?? kind : undefined;
    const label = itemName ?? 'It';
    const at = gapOf(t);
    if (at === undefined && t.type === 'sec') {
      // On a section: saved there. An item the shelf has a section for goes to that one instead.
      const g = gs[t.index];
      const home = kind ? gs.findIndex((x) => fits(x, kind, parent)) : -1;
      if (home >= 0 && home !== t.index) {
        return { ok: true, op: 'save', groups: gs, section: home, saveOn: home, text: `Save ${label} on ${names(gs[home].top)}, where its kind goes. Not in the cart.` };
      }
      const isFit = home >= 0;
      return {
        ok: true, op: 'save', groups: gs, section: t.index, saveOn: t.index,
        text: isFit
          ? `Save ${label} on ${names(g.top)}. It stays on your list, not in the cart.`
          : `${label}${kind ? ` is ${names(kind)}` : ''} but is shelved here. It will show as its own chip in ${names(g.top)}. Not in the cart.`,
      };
    }
    if (!top || !kind) return { ok: false, text: `${label} has no kind yet, so it can only go on a section.` };
    const gapAt = at ?? 0;
    // Next to a section of the same kind: saved on it.
    const near = gs.findIndex((x) => x.top === top);
    if (near >= 0) {
      return { ok: true, op: 'save', groups: gs, section: near, saveOn: near, text: `Save ${label} on the ${names(top)} section. Not in the cart.` };
    }
    const place = where(gapAt);
    // A section made by an item is the whole category, and stays only while items are on it.
    gs.splice(gapAt, 0, { top, ids: [top], all: true, auto: true });
    return { ok: true, op: 'insertSave', groups: gs, gap: gapAt, saveOn: gapAt, text: `New section ${names(top)}${place}, with ${label} saved on it. Not in the cart.` };
  }

  // A category (or department) or a subcategory.
  const ids = src.kind === 'cat' ? src.ids : [src.id];
  if (!ids.length) return { ok: false, text: '' };
  const first = ids[0];
  const top = parent(first) ?? first;
  const isSub = src.kind === 'sub' && parent(first) !== undefined;
  const what = isSub ? `${names(top)} with ${names(first)}` : ids.length > 1 ? ids.map(names).join(' and ') : names(first);
  const gapAt = gapOf(t);
  if (gapAt === undefined && t.type === 'sec') {
    const g = gs[t.index];
    if (g.top === top) {
      if (g.auto) { g.auto = false; return { ok: true, op: 'pin', groups: gs, section: t.index, text: `Pin ${names(top)} to this shelf, so it stays even when empty.` }; }
      if (!isSub) return { ok: false, text: `${names(top)} is already here.` };
      if (g.all) return { ok: false, text: `${names(top)} already includes ${names(first)}.` };
      if (g.ids.includes(first)) return { ok: false, text: `${names(first)} is already listed under ${names(top)}.` };
      g.ids.push(first);
      return { ok: true, op: 'chip', groups: gs, section: t.index, text: `Add ${names(first)} to ${names(top)}.` };
    }
    // A different kind dropped on a section goes beside it, on the nearer side. It never replaces it.
    return planInsert(gs, ids, top, isSub, t.zone === 'left' ? t.index : t.index + 1, parent, names, what, where);
  }
  return planInsert(gs, ids, top, isSub, gapAt ?? 0, parent, names, what, where);
}

function planInsert(
  gs: Group[], ids: string[], top: string, isSub: boolean, at: number, parent: ParentFn, names: (id: string) => string,
  what: string, where: (at: number) => string,
): Plan {
  // Next to a section of the same kind it joins it instead of making a twin.
  const near = [at - 1, at].find((i) => gs[i]?.top === top);
  if (near !== undefined) {
    const g = gs[near];
    if (g.auto) { g.auto = false; return { ok: true, op: 'pin', groups: gs, section: near, text: `Pin ${names(top)} to this shelf, so it stays even when empty.` }; }
    if (!isSub) return { ok: false, text: `${names(top)} is already next to this spot.` };
    if (g.all) return { ok: false, text: `${names(top)} already includes ${names(ids[0])}.` };
    if (g.ids.includes(ids[0])) return { ok: false, text: `${names(ids[0])} is already listed under ${names(top)}.` };
    g.ids.push(ids[0]);
    return { ok: true, op: 'chip', groups: gs, section: near, text: `Add ${names(ids[0])} to the ${names(top)} section beside it.` };
  }
  const place = where(at);
  gs.splice(at, 0, ...groupStack(isSub ? [ids[0]] : ids, parent));
  return { ok: true, op: 'insert', groups: gs, gap: at, text: `New section ${what}${place}.` };
}

/** Where along a place (0–1) section `index` of `count` sections sits, its middle, for saving an item there. */
export const sectionMiddle = (index: number, count: number): number => (count <= 0 ? 0.5 : (index + 0.5) / count);

/** The section (index) a spot 0–1 along a place lands in, given the entries each section stands for. */
export function sectionAt(groups: readonly Group[], u: number): number | undefined {
  const n = groups.reduce((a, g) => a + g.ids.length, 0);
  if (!n) return undefined;
  let start = 0;
  for (let i = 0; i < groups.length; i++) {
    const end = start + groups[i].ids.length;
    if (u < end / n || i === groups.length - 1) return i;
    start = end;
  }
  return groups.length - 1;
}

/** Where an item of `categoryId` belongs on a place: the section that already stocks its kind, or a new one of that kind. */
export interface SectionPlacement {
  /** Exact spot in that section, or the place id when the item has no kind. */
  key: string;
  /** The new section, when the place did not already stock the kind. */
  patch?: StockPatch & { own?: string[]; auto?: string[] };
  /** The section's category, when there is one. */
  categoryId?: string;
}

/** A spot in the middle of the section at `t` (0–1) along the place. */
function spotAlong(place: Place, t: number): string {
  const alongX = place.kind === 'shelf' || runsAlongX(place);
  return exactKey(place.id, alongX ? { u: t, v: 0.5 } : { u: 0.5, v: t });
}

/**
 * The section an item belongs in, without asking. A shelf that already stocks
 * its kind (or that kind's category) gets the item in the middle of that
 * section. Otherwise a section of the kind is added at the end.
 */
export function placeInSection(place: Place, categoryId: string | undefined, parent: ParentFn): SectionPlacement {
  const stack = [...(place.own ?? place.categories)];
  const groups = groupStack(stack, parent, place.auto);
  const match = categoryId === undefined ? -1 : groups.findIndex((g) => fits(g, categoryId, parent));
  if (match >= 0) return { key: spotAlong(place, groupMiddle(groups, match)), categoryId: groups[match].top };
  if (!categoryId) return { key: place.id };
  const top = parent(categoryId) ?? categoryId;
  const next = [...stack, top];
  const nextGroups = groupStack(next, parent, [...(place.auto ?? []), top]);
  const index = nextGroups.findIndex((g) => g.top === top);
  // The section is there for this item: it goes when the last item of its kind does.
  const patch = { ...patchFor(place, next), auto: autoOf(nextGroups), ...(place.own && { own: next }) };
  return { key: spotAlong(place, groupMiddle(nextGroups, index)), patch, categoryId: nextGroups[index]?.top ?? top };
}

/** The middle of a section along its place (0–1): its entries are equal shares of the place. */
export function groupMiddle(groups: readonly Group[], index: number): number {
  const n = groups.reduce((a, g) => a + g.ids.length, 0) || 1;
  const start = groups.slice(0, index).reduce((a, g) => a + g.ids.length, 0);
  return (start + groups[index].ids.length / 2) / n;
}

/**
 * The order the editor steps through places: each aisle's two sides (left, then right), aisles in walking order, then
 * every other shelf and area top to bottom.
 */
export function sectionOrder(layout: Pick<StoreLayout, 'places' | 'aisles'>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (id: string) => { if (!seen.has(id) && layout.places.some((p) => p.id === id)) { seen.add(id); out.push(id); } };
  const aisles = [...(layout.aisles ?? [])].sort((a, b) => a.x - b.x || a.y - b.y);
  for (const a of aisles) { for (const id of a.lo ?? []) add(id); for (const id of a.hi ?? []) add(id); }
  const rest = [...layout.places].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const p of rest) add(p.id);
  return out;
}

/** The place across the aisle from a shelf (the other side), and which side the shelf itself is. */
export function otherSide(layout: Pick<StoreLayout, 'places' | 'aisles'>, placeId: string): { side: 'left' | 'right'; aisle: string; aisleId: string; other?: Place } | undefined {
  const a = (layout.aisles ?? []).find((x) => x.lo?.includes(placeId) || x.hi?.includes(placeId));
  if (!a) return undefined;
  const side = a.lo?.includes(placeId) ? 'left' : 'right';
  const me = layout.places.find((p) => p.id === placeId);
  const ids = (side === 'left' ? a.hi : a.lo) ?? [];
  // The facing shelf that overlaps this one most along the aisle.
  const along = (p: Place) => (p.kind === 'shelf' && p.orientation === 'vertical' ? [p.y, p.y + p.length] : p.kind === 'shelf' ? [p.x, p.x + p.length] : [p.x, p.x + p.w]);
  const mine = me ? along(me) : [0, 0];
  const other = ids.map((id) => layout.places.find((p) => p.id === id)).filter((p): p is Place => !!p)
    .sort((p, q) => overlap(along(q), mine) - overlap(along(p), mine))[0];
  return { side, aisle: a.label, aisleId: a.id, other };
}
const overlap = (a: number[], b: number[]) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
