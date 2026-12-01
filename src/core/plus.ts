import { aisleShelves, selectionRect } from './aisles';
import { footprint } from './geometry';
import { sequenceLabels } from './labels';
import { learnPattern, nextShelves } from './rows';
import type { AisleLabel, Place, Point, Rect, Shelf, StoreLayout } from './types';

/**
 * The "+" handles on a selected shelf, aisle or area: one on each side, each making the next block there (a new aisle
 * of shelves across a walkway, the same aisle carried on past a cross aisle, or a new area beside an area).
 */

export type PlusSide = 'left' | 'right' | 'up' | 'down';
export type PlusSource = { kind: 'shelf' | 'area' | 'aisle'; id: string };

/** Squares of cross aisle left when an aisle is carried on past its end. */
export const PASSAGE = 2;

export interface PlusPlan {
  side: PlusSide;
  /** Where the handle is drawn (grid units). */
  at: Point;
  /** Shelves to add (ids blank). */
  shelves: Shelf[];
  /** An area to add. */
  area?: Rect;
  /** A new walkway, with its number; no label means it is to be asked. */
  aisle?: { rect: Rect; label?: string };
  /** What to add to an existing aisle's label so it carries on over the passage and the new run. */
  stretch?: { id: string; add: Rect };
  /** How the new aisle might be numbered, when that isn't clear. */
  ask?: string[];
}

const NUMBERED = /^\s*aisle\s+(\d+)\s*$/i;
const numberOf = (a: AisleLabel): number | undefined => { const m = NUMBERED.exec(a.label); return m ? Number(m[1]) : undefined; };
const isUp = (a: Rect) => a.h >= a.w;
const sameRow = (a: AisleLabel, ref: Rect) => isUp(a) === isUp(ref) && (isUp(ref)
  ? a.y < ref.y + ref.h && ref.y < a.y + a.h : a.x < ref.x + ref.w && ref.x < a.x + a.w);
const acrossOf = (a: Rect) => (isUp(a) ? a.x : a.y);

/** The aisles of the same row as `ref`, in order across it, with the way their numbers run (+1 up, -1 down, 0 unclear). */
function rowNumbers(l: StoreLayout, ref: Rect): { row: { a: AisleLabel; n: number }[]; dir: 1 | -1 | 0 } {
  const row = (l.aisles ?? []).filter((a) => sameRow(a, ref)).map((a) => ({ a, n: numberOf(a) }))
    .filter((r): r is { a: AisleLabel; n: number } => r.n !== undefined).sort((p, q) => acrossOf(p.a) - acrossOf(q.a));
  let dir: 1 | -1 | 0 = 0;
  if (row.length >= 2) {
    const up = row.every((r, i) => i === 0 || r.n > row[i - 1].n);
    const down = row.every((r, i) => i === 0 || r.n < row[i - 1].n);
    dir = up ? 1 : down ? -1 : 0;
  }
  return { row, dir };
}

/**
 * The number for a new aisle `sign` (+1: further across, -1: back) from the aisle next to it. The next number in the
 * row's direction when that's clear and free; otherwise the choices, to ask.
 */
export function numberNewAisle(l: StoreLayout, beside: Rect | undefined, sign: -1 | 1): { label?: string; ask?: string[] } {
  if (!beside) return {};
  const { row, dir } = rowNumbers(l, beside);
  if (!row.length) return {};
  const near = [...row].sort((p, q) => Math.abs(acrossOf(p.a) - acrossOf(beside)) - Math.abs(acrossOf(q.a) - acrossOf(beside)))[0];
  const used = new Set((l.aisles ?? []).map(numberOf).filter((n): n is number => n !== undefined));
  // Numbers run a known way: the next one that way. Unclear (one numbered aisle): further across carries on upward; going
  // back is a question.
  const step = dir !== 0 ? sign * dir : sign > 0 ? 1 : 0;
  if (step !== 0 && near.n + step >= 1 && !used.has(near.n + step)) return { label: `Aisle ${near.n + step}` };
  let free = 1;
  while (used.has(free)) free++;
  const options = [near.n + 1, near.n - 1, free].filter((n, i, all) => n >= 1 && !used.has(n) && all.indexOf(n) === i).map((n) => `Aisle ${n}`);
  return { ask: options };
}

const alongRange = (s: Shelf): [number, number] => (s.orientation === 'vertical' ? [s.y, s.y + s.length] : [s.x, s.x + s.length]);
const acrossAt = (s: Shelf) => (s.orientation === 'vertical' ? s.x : s.y);

/** Labels for new shelves that carry on from `base` ("Shelf 3" → "Shelf 4", "3L" → "4L"), or blank to take the next free name. */
function carryOn(l: StoreLayout, base: Shelf, count: number): string[] {
  const taken = new Set(l.places.map((p) => p.label.trim().toLowerCase()));
  const seq = base.label.trim() ? sequenceLabels(base.label, count + 1, l.labels).slice(1) : [];
  return Array.from({ length: count }, (_, i) => (seq[i] && !taken.has(seq[i].toLowerCase()) ? seq[i] : ''));
}

const sideAt = (box: Rect, side: PlusSide): Point => {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const gap = 1.4;
  return side === 'left' ? { x: box.x - gap, y: cy } : side === 'right' ? { x: box.x + box.w + gap, y: cy }
    : side === 'up' ? { x: cx, y: box.y - gap } : { x: cx, y: box.y + box.h + gap };
};

const free = (l: StoreLayout, r: Rect, ignore: Set<string> = new Set()) =>
  r.x >= 0 && r.y >= 0 && r.x + r.w <= l.width && r.y + r.h <= l.height
  && !l.places.some((p) => !ignore.has(p.id) && overlaps(footprint(p), r));
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const shifted = (s: Shelf, by: number): Shelf => (s.orientation === 'vertical' ? { ...s, y: s.y + by } : { ...s, x: s.x + by });

/** The handles a selection has, and what each would make. Sides with no room have none. */
export function plusPlans(l: StoreLayout, src: PlusSource): PlusPlan[] {
  if (src.kind === 'area') return areaPlans(l, src.id);
  const aisle = src.kind === 'aisle' ? (l.aisles ?? []).find((a) => a.id === src.id) : undefined;
  const shelf = src.kind === 'shelf' ? l.places.find((p): p is Shelf => p.id === src.id && p.kind === 'shelf') : undefined;
  if (!aisle && !shelf) return [];
  const vertical = aisle ? isUp(aisle) : shelf!.orientation === 'vertical';
  const group = aisle ? aisleShelves(l, aisle) : [shelf!];
  const box = aisle ? selectionRect(l, [aisle.id]) ?? aisle : footprint(shelf!);
  const plans: PlusPlan[] = [];

  // Across the aisles: a new aisle of shelves on that side.
  for (const side of (vertical ? ['left', 'right'] : ['up', 'down']) as PlusSide[]) {
    const sign = side === 'left' || side === 'up' ? -1 : 1;
    // The shelf at that edge of what is selected (the far one, for an aisle).
    const edge = [...group].sort((a, b) => sign * (acrossAt(b) - acrossAt(a)))[0];
    if (!edge) continue;
    const { lane, paired } = learnPattern(l, edge);
    const shelves = nextShelves(l, edge, sign, paired, true);
    if (!shelves.length) continue;
    const labels = carryOn(l, edge, shelves.length);
    const first = shelves[0];
    const [r0, r1] = alongRange(edge);
    // The walkway between: `lane` squares across, the run of the edge shelf along.
    const w0 = sign > 0 ? acrossAt(first) - lane : acrossAt(first) + 1;
    const rect: Rect = vertical ? { x: w0, y: r0, w: lane, h: r1 - r0 } : { x: r0, y: w0, w: r1 - r0, h: lane };
    // Which aisle it is next to: the one on the other side of the edge shelf, else the nearest in the row.
    const ref = aisle ?? (l.aisles ?? []).find((a) => (sign > 0 ? a.hi : a.lo)?.includes(edge.id));
    const numbering = (l.aisles ?? []).some((a) => overlaps(a, rect)) ? {} : numberNewAisle(l, ref ?? box, sign);
    plans.push({
      side, at: sideAt(box, side),
      shelves: shelves.map((s, i) => ({ ...s, label: labels[i] })),
      ...((l.aisles ?? []).some((a) => overlaps(a, rect)) ? {} : { aisle: { rect, ...(numbering.label && { label: numbering.label }) } }),
      ...(numbering.ask && { ask: numbering.ask }),
    });
  }

  // Along it: the same aisle carried on past a cross aisle.
  for (const side of (vertical ? ['up', 'down'] : ['left', 'right']) as PlusSide[]) {
    const sign = side === 'left' || side === 'up' ? -1 : 1;
    const ranges = group.map(alongRange);
    if (aisle) ranges.push(vertical ? [aisle.y, aisle.y + aisle.h] : [aisle.x, aisle.x + aisle.w]);
    const lo = Math.min(...ranges.map((r) => r[0]));
    const hi = Math.max(...ranges.map((r) => r[1]));
    const by = sign * (hi - lo + PASSAGE);
    const copies = group.map((s) => shifted(s, by));
    const ignore = new Set(group.map((s) => s.id));
    if (!copies.every((c) => free(l, footprint(c), ignore))) continue;
    let add: Rect | undefined;
    if (aisle) {
      // The passage and the new run, as one rectangle with the aisle's own width.
      add = vertical
        ? { x: aisle.x, w: aisle.w, y: sign > 0 ? aisle.y + aisle.h : aisle.y + by, h: aisle.h + PASSAGE }
        : { y: aisle.y, h: aisle.h, x: sign > 0 ? aisle.x + aisle.w : aisle.x + by, w: aisle.w + PASSAGE };
    }
    plans.push({ side, at: sideAt(box, side), shelves: copies, ...(aisle && add && { stretch: { id: aisle.id, add } }) });
  }
  return plans;
}

/** A new area of the same size beside an area, a square apart. */
function areaPlans(l: StoreLayout, id: string): PlusPlan[] {
  const area = l.places.find((p): p is Extract<Place, { kind: 'area' }> => p.id === id && p.kind === 'area');
  if (!area) return [];
  const box = footprint(area);
  const ignore = new Set([id]);
  const out: PlusPlan[] = [];
  for (const side of ['left', 'right', 'up', 'down'] as PlusSide[]) {
    const r: Rect = side === 'left' ? { ...box, x: box.x - box.w - 1 } : side === 'right' ? { ...box, x: box.x + box.w + 1 }
      : side === 'up' ? { ...box, y: box.y - box.h - 1 } : { ...box, y: box.y + box.h + 1 };
    if (!free(l, r, ignore) || (l.aisles ?? []).some((a) => overlaps(a, r))) continue;
    out.push({ side, at: sideAt(box, side), shelves: [], area: r });
  }
  return out;
}

/** What a handle adds, as the app applies it. */
export type PlusBlock = Pick<PlusPlan, 'shelves' | 'area' | 'aisle' | 'stretch'>;
