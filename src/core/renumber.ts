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

/** What a long press should renumber: the aisle, or a shelf block, or the one shelf. */
export function renumberSeed(l: StoreLayout, hit: { kind: string; placeId?: string; aisleId?: string }): string[] {
  if (hit.kind === 'aisle' && hit.aisleId) return [hit.aisleId];
  if (hit.kind === 'place' && hit.placeId) {
    const expanded = expandSelection(l, [hit.placeId]);
    if (expanded.length > 1) return expanded;
    const aisle = (l.aisles ?? []).find((a) => aisleShelves(l, a).some((s) => s.id === hit.placeId));
    if (aisle) return [aisle.id];
    return [hit.placeId];
  }
  return [];
}

/** The number (or label) the field starts at: the first aisle's number, else the first shelf's label. */
export function renumberStartLabel(l: StoreLayout, ids: string[]): string {
  const order = selectionOrder(l, ids);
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
 * The labels a renumber would write. Aisles in the selection are numbered
 * on their own (left to right, or top to bottom); shelves named like "6L"
 * beside those aisles take the new chip number and keep the side letters.
 * A selection with no aisles numbers the shelves themselves.
 */
export function renumberPlan(
  l: StoreLayout,
  ids: string[],
  startLabel: string,
  opts: { flip?: boolean } = {},
): RenumberChange[] {
  const order = selectionOrder(l, ids);
  const aisleIds = order.filter((o) => o.kind === 'aisle');
  let targets = aisleIds.length ? aisleIds : order;
  if (opts.flip) targets = [...targets].reverse();
  if (!targets.length) return [];
  const labels = sequenceLabels(startLabel, targets.length, l.labels);
  const plan: RenumberChange[] = targets.map((o, i) => ({ kind: o.kind, id: o.id, label: labels[i] }));
  if (!aisleIds.length) return plan;
  for (const item of plan) {
    if (item.kind !== 'aisle') continue;
    const aisle = l.aisles?.find((a) => a.id === item.id);
    if (!aisle) continue;
    const oldN = chipNumber(aisle.label);
    const newN = chipNumber(item.label);
    if (oldN === undefined || newN === undefined || oldN === newN) continue;
    for (const s of aisleShelves(l, aisle)) {
      const m = /^(\d+)([A-Za-z]+)$/.exec(s.label.trim());
      if (m && Number(m[1]) === oldN) plan.push({ kind: 'place', id: s.id, label: `${newN}${m[2]}` });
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
