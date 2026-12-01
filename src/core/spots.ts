import { footprint } from './geometry';
import type { Rect, StoreLayout } from './types';

/**
 * Where a new area could go: a handful of free rectangles on the floor, spread out and
 * preferring the walls, shown as numbered spots on the map. Tap one to place the department
 * there (it can be moved and resized after).
 */

/** The sizes tried, biggest first: a department-sized area, then smaller ones if the floor is full. */
export const AREA_SIZES: { w: number; h: number }[] = [{ w: 6, h: 4 }, { w: 4, h: 3 }, { w: 3, h: 2 }];

/** The most spots offered at once. */
export const MAX_SPOTS = 5;

/** Squares that can't take a new area: shelves, areas, aisles' walkways (each with a one-square gap), the door and checkout. */
function taken(layout: StoreLayout): boolean[][] {
  const grid = Array.from({ length: layout.height }, () => new Array<boolean>(layout.width).fill(false));
  const mark = (r: Rect, gap: number) => {
    for (let y = Math.max(0, r.y - gap); y < Math.min(layout.height, r.y + r.h + gap); y++) {
      for (let x = Math.max(0, r.x - gap); x < Math.min(layout.width, r.x + r.w + gap); x++) grid[y][x] = true;
    }
  };
  for (const p of layout.places) mark(footprint(p), 1);
  for (const a of layout.aisles ?? []) mark(a, 0);
  // The door and checkout, with room to walk in front of them.
  mark({ x: layout.entrance.x - 1, y: layout.entrance.y - 1, w: 3, h: 2 }, 1);
  mark({ x: layout.checkout.x - 1, y: layout.checkout.y - 1, w: 3, h: 2 }, 1);
  return grid;
}

/** How far a rectangle is from the nearest edge of the store (0: against a wall). */
const wallGap = (r: Rect, layout: StoreLayout) => Math.min(r.x, r.y, layout.width - (r.x + r.w), layout.height - (r.y + r.h));

/** Free rectangles of one size, all of them. */
function fits(layout: StoreLayout, size: { w: number; h: number }): Rect[] {
  const grid = taken(layout);
  const out: Rect[] = [];
  for (let y = 0; y + size.h <= layout.height; y++) {
    for (let x = 0; x + size.w <= layout.width; x++) {
      let free = true;
      for (let dy = 0; dy < size.h && free; dy++) for (let dx = 0; dx < size.w; dx++) if (grid[y + dy][x + dx]) { free = false; break; }
      if (free) out.push({ x, y, ...size });
    }
  }
  return out;
}

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/**
 * Up to `max` free spots of one size, spread apart, against the walls where there's room. Numbered in
 * reading order (top to bottom, left to right) so the numbers on the map make sense.
 */
export function freeSpots(layout: StoreLayout, size: { w: number; h: number }, max = MAX_SPOTS): Rect[] {
  const all = fits(layout, size);
  if (!all.length) return [];
  const best = Math.min(...all.map((r) => wallGap(r, layout)));
  // Against a wall (or as near as there is room); the middle of the floor only when the walls are taken.
  const pool = all.filter((r) => wallGap(r, layout) <= best + 2);
  pool.sort((a, b) => wallGap(a, layout) - wallGap(b, layout) || a.y - b.y || a.x - b.x);
  const picked: Rect[] = [pool[0]];
  while (picked.length < max) {
    let far: Rect | undefined;
    let farDist = 0;
    for (const r of pool) {
      const c = centre(r);
      const d = Math.min(...picked.map((p) => Math.hypot(centre(p).x - c.x, centre(p).y - c.y)));
      if (d > farDist) { farDist = d; far = r; }
    }
    // Stop when the rest would sit on top of what's picked.
    if (!far || farDist < Math.max(size.w, size.h)) break;
    picked.push(far);
  }
  return picked.sort((a, b) => a.y - b.y || a.x - b.x);
}

/** The spots to offer: the biggest size that has room, falling back to smaller ones; none if the floor is full. */
export function areaSpots(layout: StoreLayout): { spots: Rect[]; size: { w: number; h: number } | undefined } {
  for (const size of AREA_SIZES) {
    const spots = freeSpots(layout, size);
    if (spots.length) return { spots, size };
  }
  return { spots: [], size: undefined };
}
