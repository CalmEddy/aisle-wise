import { aisleShelves, isAisleFloor } from './aisles';
import { shelvesAcross } from './build';
import { contains, footprint, placeAt } from './geometry';
import type { Point, StoreLayout } from './types';

/** What a long-press on the shop map landed on. */
export type ShopHit =
  | { kind: 'place'; placeId: string; cell: Point }
  | { kind: 'aisle'; aisleId?: string; placeId?: string; cell: Point }
  | { kind: 'floor'; cell: Point };

/** A shop-map tool. The word is the button's accessible name; the menu shows the icon. */
export type ShopToolId =
  | 'sections' | 'move' | 'resize' | 'turn' | 'delete'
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

/** Tools that apply to that long-press. A shelf can turn; an area cannot. */
export function shopTools(layout: StoreLayout, hit: ShopHit): ShopToolId[] {
  if (hit.kind === 'place') {
    const place = layout.places.find((p) => p.id === hit.placeId);
    const ids: ShopToolId[] = ['sections', 'move', 'resize'];
    if (place?.kind === 'shelf') ids.push('turn');
    ids.push('delete');
    return ids;
  }
  if (hit.kind === 'aisle') return hit.placeId ? ['sections', 'cut'] : ['cut'];
  return ['shelf', 'area', 'brush', 'door', 'checkout'];
}
