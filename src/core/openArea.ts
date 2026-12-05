import { nextLabel, free } from './build';
import { cutUnder } from './cut';
import { clearFor } from './expand';
import { exactKey, exactSpotAt, footprint } from './geometry';
import type { Area, Product, Rect, StoreLayout, Temp } from './types';

/**
 * "Where was it?" → Open: a table, case or stand dragged onto the map. The area takes the squares under
 * it; any shelves there are cut to make room (the same cut as the Cut tool, so saved spots follow the half
 * they were on); whatever else is in the way (another area) slides aside, and the store grows if it has to.
 * Pure: the preview while dragging and the saved result both come from here.
 */

export const OPEN_AREA_MIN = 1;
export const OPEN_AREA_MAX = 8;
/** What a new one starts as: a table's worth. */
export const OPEN_AREA_SIZE = { w: 3, h: 2 };

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const newId = () => Math.random().toString(36).slice(2, 8);

/** The rectangle kept inside the store and at least one square each way. */
export function clampOpenRect(l: StoreLayout, r: Rect): Rect {
  const w = Math.max(OPEN_AREA_MIN, Math.min(OPEN_AREA_MAX, l.width, Math.round(r.w)));
  const h = Math.max(OPEN_AREA_MIN, Math.min(OPEN_AREA_MAX, l.height, Math.round(r.h)));
  return {
    x: Math.max(0, Math.min(l.width - w, Math.round(r.x))),
    y: Math.max(0, Math.min(l.height - h, Math.round(r.y))),
    w, h,
  };
}

/** Free floor for a new one: the nearest free rectangle of that size to the middle of the store (or the middle, if none). */
export function startOpenRect(l: StoreLayout, size = OPEN_AREA_SIZE): Rect {
  const w = Math.min(size.w, l.width);
  const h = Math.min(size.h, l.height);
  const cx = (l.width - w) / 2;
  const cy = (l.height - h) / 2;
  let best: Rect | undefined;
  let bestD = Infinity;
  for (let y = 0; y + h <= l.height; y++) {
    for (let x = 0; x + w <= l.width; x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d >= bestD) continue;
      let ok = true;
      for (let yy = y; yy < y + h && ok; yy++) for (let xx = x; xx < x + w && ok; xx++) ok = free(l, { x: xx, y: yy });
      if (ok) { best = { x, y, w, h }; bestD = d; }
    }
  }
  return best ?? clampOpenRect(l, { x: Math.round(cx), y: Math.round(cy), w, h });
}

export interface OpenAreaPlan {
  layout: StoreLayout;
  products: Product[];
  area: Area;
  /** Where on the area the item is saved. */
  spotKey: string;
  /** Shelves cut to make room. */
  cut: number;
  /** Other places that slid aside. */
  moved: number;
  /** The store grew (or shifted) to fit. */
  grown: boolean;
}

export function planOpenArea(
  l: StoreLayout,
  products: Product[],
  want: Rect,
  opts: { label?: string; temp?: Temp; categoryId?: string } = {},
): OpenAreaPlan {
  const rect = clampOpenRect(l, want);
  const cut = cutUnder(l, products, rect);
  let layout = cut.layout;
  let at = rect;
  let moved = 0;
  let grown = false;
  if (layout.places.some((p) => overlaps(footprint(p), rect))) {
    const cleared = clearFor(layout, [rect], { gap: 0 });
    layout = cleared.layout;
    at = { ...rect, x: rect.x + cleared.shift.x, y: rect.y + cleared.shift.y };
    moved = Object.values(cleared.shiftById).filter((d) => d.x || d.y).length;
    grown = Object.keys(cleared.grown).length > 0 || !!cleared.shift.x || !!cleared.shift.y;
  }
  const area: Area = {
    kind: 'area', id: `a-${newId()}`, label: opts.label?.trim() || nextLabel(layout, 'area'), ...at,
    categories: opts.categoryId ? [opts.categoryId] : [],
    ...(opts.temp && { temp: opts.temp }),
  };
  layout = { ...layout, places: [...layout.places, area] };
  return {
    layout, products: cut.products, area, cut: cut.cut, moved, grown,
    spotKey: exactKey(area.id, exactSpotAt(area, at.x + at.w / 2, at.y + at.h / 2)),
  };
}
