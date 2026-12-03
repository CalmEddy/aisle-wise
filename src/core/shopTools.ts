import { aisleShelves, isAisleFloor } from './aisles';
import { shelvesAcross } from './build';
import { contains, footprint, placeAt } from './geometry';
import type { Point, StoreLayout } from './types';

/** What a long-press on the shop map landed on. */
export type ShopHit =
  | { kind: 'place'; placeId: string; cell: Point }
  | { kind: 'aisle'; aisleId?: string; placeId?: string; cell: Point }
  | { kind: 'floor'; cell: Point };

/** A shop-map tool. The word is the button's name, under its icon. */
export type ShopToolId =
  | 'sections' | 'move' | 'resize' | 'turn' | 'renumber' | 'delete'
  | 'shelf' | 'area' | 'brush' | 'cut' | 'door' | 'checkout';

function nearer(layout: StoreLayout, cell: Point, ids: string[]): string | undefined {
  let best: { id: string; d: number } | undefined;
  for (const id of ids) {
    const p = layout.places.find((x) => x.id === id);
    if (!p) continue;
    const f = footprint(p);
    const dx = cell.x < f.x ? f.x - cell.x : Math.max(0, cell.x - (f.x + f.w - 1));
    const dy = cell.y < f.y ? f.y - cell.y : Math.max(0, cell.y - (f.y + f.h - 1));
    const d = dx + dy;
    if (!best || d < best.d) best = { id, d };
  }
  return best?.id;
}

/** Shelf, area, aisle walkway, or open floor at this square. */
export function shopTarget(layout: StoreLayout, cell: Point): ShopHit {
  const on = placeAt(layout, cell);
  if (on && (on.kind === 'shelf' || on.kind === 'area')) return { kind: 'place', placeId: on.id, cell };
  if (isAisleFloor(layout, cell)) {
    const aisle = (layout.aisles ?? []).find((a) => contains(a, cell));
    const ids = aisle
      ? aisleShelves(layout, aisle).map((s) => s.id)
      : shelvesAcross(layout, cell, 6).map((s) => s.shelfId);
    return { kind: 'aisle', aisleId: aisle?.id, placeId: nearer(layout, cell, ids), cell };
  }
  return { kind: 'floor', cell };
}

/**
 * Tools for that long-press. A shelf can turn and resize; an area is moved
 * with the arrow. An aisle can be moved, resized, and renumbered from its chip.
 */
export function shopTools(layout: StoreLayout, hit: ShopHit): ShopToolId[] {
  if (hit.kind === 'place') {
    const place = layout.places.find((p) => p.id === hit.placeId);
    const ids: ShopToolId[] = ['sections', 'move'];
    if (place?.kind === 'shelf') ids.push('resize', 'turn');
    ids.push('renumber', 'delete');
    return ids;
  }
  if (hit.kind === 'aisle') {
    const ids: ShopToolId[] = [];
    if (hit.placeId) ids.push('sections');
    if (hit.aisleId) ids.push('move', 'resize', 'renumber');
    ids.push('cut');
    return ids;
  }
  return ['shelf', 'area', 'brush', 'door', 'checkout'];
}
