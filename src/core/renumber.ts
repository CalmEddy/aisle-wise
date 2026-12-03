import { aisleShelves } from './aisles';
import { expandSelection } from './groups';
import { sequenceLabels } from './labels';
import type { Place, Shelf, StoreLayout } from './types';

/**
 * Order selected places/aisles for sequential renaming: shelves along a row
 * (horizontal → top to bottom, vertical → left to right); aisle labels by
 * the same geometry. Mixed selections: aisles first (geometric), then
 * loose places.
 */
export function selectionOrder(l: StoreLayout, ids: string[]): { kind: 'aisle' | 'place'; id: string }[] {
  const idSet = new Set(ids);
  const aisles = (l.aisles ?? []).filter((a) => idSet.has(a.id));
  const places = l.places.filter((p) => idSet.has(p.id));

  const aisleVertical = aisles.length
    ? aisles.filter((a) => a.h >= a.w).length * 2 >= aisles.length
    : true;
  const sortedAisles = [...aisles].sort((a, b) => {
    if (aisleVertical) return a.x !== b.x ? a.x - b.x : a.y - b.y;
    return a.y !== b.y ? a.y - b.y : a.x - b.x;
  });

  const shelves = places.filter((p): p is Shelf => p.kind === 'shelf');
  const areas = places.filter((p) => p.kind === 'area');
  const shelfVertical = shelves.length
    ? shelves.filter((s) => s.orientation === 'vertical').length * 2 >= shelves.length
    : true;
  const sortedShelves = [...shelves].sort((a, b) => {
    // Across-axis first (row order), then along.
    if (shelfVertical) return a.x !== b.x ? a.x - b.x : a.y - b.y;
    return a.y !== b.y ? a.y - b.y : a.x - b.x;
  });
  const sortedAreas = [...areas].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

  return [
    ...sortedAisles.map((a) => ({ kind: 'aisle' as const, id: a.id })),
    ...sortedShelves.map((s) => ({ kind: 'place' as const, id: s.id })),
    ...sortedAreas.map((a) => ({ kind: 'place' as const, id: a.id })),
  ];
}

/** The number on an aisle chip ("Aisle 6" or "6"). */
function chipNumber(label: string): number | undefined {
  const m = /^\s*(?:aisle\s+)?(\d+)\s*$/i.exec(label.trim());
  return m ? Number(m[1]) : undefined;
}

/** Left of a vertical aisle (or above a horizontal one) is L; the other side is R. */
function shelfSide(a: { x: number; y: number; w: number; h: number }, s: Shelf): 'L' | 'R' {
  const vertical = a.h >= a.w;
  return (vertical ? s.x : s.y) < (vertical ? a.x : a.y) ? 'L' : 'R';
}

/**
 * A shelf beside an aisle takes that aisle's number, and keeps L or R for the side.
 * An aisle with no number keeps its name ("Produce L").
 */
export function sideLabel(aisleLabel: string, side: 'L' | 'R'): string {
  const n = chipNumber(aisleLabel);
  if (n !== undefined) return `${n}${side}`;
  const name = aisleLabel.trim();
  return name ? `${name} ${side}` : side;
}

/** Aisles named in the selection, plus the aisle of every selected shelf that stands beside one. */
function aislesTouched(l: StoreLayout, ids: string[]): string[] {
  const want = new Set(ids);
  const out: string[] = [];
  for (const a of l.aisles ?? []) {
    if (want.has(a.id) || aisleShelves(l, a).some((s) => want.has(s.id))) out.push(a.id);
  }
  return out;
}

/** What a long press should renumber: the aisle of a side shelf, a shelf block, or the one shelf. */
export function renumberSeed(l: StoreLayout, hit: { kind: string; placeId?: string; aisleId?: string }): string[] {
  if (hit.kind === 'aisle' && hit.aisleId) return [hit.aisleId];
  if (hit.kind === 'place' && hit.placeId) {
    const expanded = expandSelection(l, [hit.placeId]);
    const aisles = aislesTouched(l, expanded);
    if (aisles.length) {
      const onAisle = new Set(aisles.flatMap((id) => {
        const a = l.aisles?.find((x) => x.id === id);
        return a ? aisleShelves(l, a).map((s) => s.id) : [];
      }));
      return [...aisles, ...expanded.filter((id) => !aisles.includes(id) && !onAisle.has(id))];
    }
    return expanded;
  }
  return [];
}

/** The number the field starts at: the first aisle's number, else the first shelf's label. */
export function renumberStartLabel(l: StoreLayout, ids: string[]): string {
  const order = selectionOrder(l, [...ids, ...aislesTouched(l, ids)]);
  const aisle = order.find((o) => o.kind === 'aisle');
  if (aisle) {
    const label = l.aisles?.find((a) => a.id === aisle.id)?.label ?? '';
    const n = chipNumber(label);
    return n !== undefined ? String(n) : (label || '1');
  }
  const place = order[0] ? l.places.find((p) => p.id === order[0].id) : undefined;
  return place?.label || '1';
}

/**
 * A typed start. Digits on a selection of "Aisle N" chips become "Aisle N",
 * so the shelves' side letters stay attached to that number.
 */
export function renumberTypedStart(l: StoreLayout, ids: string[], raw: string): string {
  const t = raw.trim();
  const aisles = (l.aisles ?? []).filter((a) => ids.includes(a.id));
  if (aisles.length && /^\d+$/.test(t) && aisles.some((a) => /^\s*aisle\b/i.test(a.label))) return `Aisle ${t}`;
  return t || '1';
}

export interface RenumberChange {
  kind: 'aisle' | 'place';
  id: string;
  label: string;
}

/**
 * The labels a renumber would write. Aisles in the selection (and the aisle
 * of every selected side shelf) are numbered on their own. Every shelf beside
 * those aisles takes the new number and L or R for its side, whatever it was
 * called before. A selection with no aisles numbers the shelves themselves.
 */
export function renumberPlan(
  l: StoreLayout,
  ids: string[],
  startLabel: string,
  opts: { flip?: boolean } = {},
): RenumberChange[] {
  const touched = aislesTouched(l, ids);
  const order = selectionOrder(l, [...ids, ...touched]);
  const aisleIds = order.filter((o) => o.kind === 'aisle' && touched.includes(o.id));
  const loose = order.filter((o) => o.kind === 'place' && !touched.some((id) => {
    const a = l.aisles?.find((x) => x.id === id);
    return !!a && aisleShelves(l, a).some((s) => s.id === o.id);
  }));
  let targets = aisleIds.length ? aisleIds : loose;
  if (opts.flip) targets = [...targets].reverse();
  if (!targets.length) return [];
  const labels = sequenceLabels(startLabel, targets.length, l.labels);
  const plan: RenumberChange[] = targets.map((o, i) => ({ kind: o.kind, id: o.id, label: labels[i] }));
  for (const item of plan) {
    if (item.kind !== 'aisle') continue;
    const aisle = l.aisles?.find((a) => a.id === item.id);
    if (!aisle) continue;
    for (const s of aisleShelves(l, aisle)) {
      plan.push({ kind: 'place', id: s.id, label: sideLabel(item.label, shelfSide(aisle, s)) });
    }
  }
  return plan;
}

/**
 * Renames selected aisles and places from `startLabel` in geometric order.
 * Flipping reverses that order. Uses the store's label style for shelf codes.
 * Shelf side labels follow the aisle chips.
 */
export function renumberSelection(
  l: StoreLayout,
  ids: string[],
  startLabel: string,
  opts: { flip?: boolean } = {},
): StoreLayout {
  const plan = renumberPlan(l, ids, startLabel, opts);
  if (!plan.length) return l;
  const aisleMap = new Map(plan.filter((p) => p.kind === 'aisle').map((p) => [p.id, p.label]));
  const placeMap = new Map(plan.filter((p) => p.kind === 'place').map((p) => [p.id, p.label]));
  return {
    ...l,
    places: l.places.map((p): Place => (placeMap.has(p.id) ? { ...p, label: placeMap.get(p.id)! } : p)),
    aisles: l.aisles?.map((a) => (aisleMap.has(a.id) ? { ...a, label: aisleMap.get(a.id)! } : a)),
  };
}
