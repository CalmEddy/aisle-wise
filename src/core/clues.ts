import { exactKey, exactSpotAt, footprint } from './geometry';
import { orderOf, parentOf, stocking, stocks, topOf } from './taxonomy';
import type { Across, AisleLabel, AislePos, AisleSide, Clue, Dept, OpenNear, Place, Point, Product, Rect, Shelf, StoreLayout, Temp, Wall, WallPart } from './types';

/**
 * Plain-language item locations ("aisle 7, left, middle", "Produce"): what
 * shoppers can tell us at the shelf, with or without a map. They sort the
 * list on their own, and land on the map wherever it has matching aisle
 * labels or departments.
 */

/**
 * The names the map uses for what runs along the walls (and saved "Where was it?" answers use). Internal: the app calls
 * these categories, and each one stands for the categories listed.
 */
export const DEPTS: { id: Dept; name: string; icon: string; categories: string[] }[] = [
  // Categories and subcategories of the taxonomy (a department stocks all of a category's subcategories).
  { id: 'produce', name: 'Produce', icon: '🥬', categories: ['produce'] },
  // A place in the store (flowers, cards), not a category of its own: those are Household → Home Essentials.
  { id: 'floral', name: 'Floral', icon: '💐', categories: [] },
  { id: 'bakery', name: 'Bakery', icon: '🍞', categories: ['bakery_bread'] },
  { id: 'deli', name: 'Deli', icon: '🥪', categories: ['deli'] },
  { id: 'meat', name: 'Meat', icon: '🥩', categories: ['meat_seafood'] },
  { id: 'seafood', name: 'Seafood', icon: '🐟', categories: ['meat_fish_seafood'] },
  { id: 'dairy', name: 'Dairy', icon: '🥛', categories: ['dairy_eggs', 'cheese'] },
  { id: 'frozen', name: 'Frozen', icon: '🧊', categories: ['frozen'] },
  { id: 'pharmacy', name: 'Pharmacy', icon: '💊', categories: ['personal_health'] },
];
const deptOf = (id: Dept) => DEPTS.find((d) => d.id === id)!;

/** The department an item's category usually belongs to (e.g. Fruit → Produce). */
export function guessDept(categoryId?: string): Dept | undefined {
  if (!categoryId) return undefined;
  // Its own subcategory first (Fish & Seafood → Seafood), then its category (Meat & Seafood → Meat).
  const parent = parentOf(categoryId);
  return (DEPTS.find((d) => d.categories.includes(categoryId)) ?? (parent ? DEPTS.find((d) => d.categories.includes(parent)) : undefined))?.id;
}

/** "12" → 12, "12B" → 12.2, "" → NaN. */
export function aisleNumber(aisle: string): number {
  const m = /^\s*(\d+)\s*([a-z])?/i.exec(aisle);
  if (!m) return NaN;
  return Number(m[1]) + (m[2] ? (m[2].toLowerCase().charCodeAt(0) - 96) / 10 : 0);
}

const POS_WORD: Record<AislePos, string> = { front: 'front', middle: 'middle', back: 'back' };
const SIDE_WORD: Record<AisleSide, string> = { L: 'left', R: 'right' };
export const WALL_WORD: Record<Wall, string> = { left: 'Left', back: 'Back', right: 'Right', front: 'Front' };
export const NEAR_WORD: Record<OpenNear, string> = { entrance: 'near the door', middle: 'in the middle', far: 'on the far side', back: 'by the back wall' };

/** Which table, case or stand an "out in the open" answer means (answers alike share one): its key on the map ("g-open-<key>"). */
/** 2 → "2nd". */
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

export function islandKey(c: Extract<Clue, { kind: 'open' }>): string {
  const near = c.near ?? 'middle';
  const across = c.across && { from: c.across.from.trim().toUpperCase(), to: c.across.to.trim().toUpperCase(), part: c.across.part ?? 'middle' };
  const where = across ? `x${across.from}-${across.to}-${across.part}` : c.aisle ? `a${c.aisle.trim().toUpperCase()}` : near;
  return `${where}-${c.fixture ?? 'any'}-${c.temp ?? 'room'}${c.n && c.n > 1 ? `-${c.n}` : ''}`;
}
const FIXTURE_WORD = { table: 'Table', case: 'Case', stand: 'Stand' } as const;

/** "Aisle 7 · left · middle", "Produce", "Freezer, aisle 14", "End of aisle 7 (front)". */
export function describeClue(c: Clue): string {
  const detail = (side?: AisleSide, pos?: AislePos) => [side && SIDE_WORD[side], pos && POS_WORD[pos]].filter(Boolean).join(' · ');
  const withDetail = (head: string, side?: AisleSide, pos?: AislePos) => {
    const d = detail(side, pos);
    return d ? `${head} · ${d}` : head;
  };
  const cold = (t?: Temp) => (t === 'frozen' ? 'Freezer, ' : t === 'chilled' ? 'Fridge, ' : '');
  switch (c.kind) {
    case 'aisle': return withDetail(c.temp ? `${cold(c.temp)}aisle ${c.aisle}` : `Aisle ${c.aisle}`, c.side, c.pos);
    case 'shelf': return c.temp ? `${cold(c.temp)}shelf ${c.code}` : `Shelf ${c.code}`;
    case 'wall': {
      const part = c.wall === 'front' && (c.part === 'left' || c.part === 'right') ? `${c.part} of the door` : c.part;
      const head = `${WALL_WORD[c.wall]} wall${part ? ` · ${part}` : ''}`;
      return c.temp ? `${cold(c.temp)}${head.toLowerCase()}` : head;
    }
    case 'open': {
      const what = c.fixture ? FIXTURE_WORD[c.fixture] : 'Out in the open';
      const where = c.across ? `across ${acrossWords(c.across)}` : c.aisle ? `by aisle ${c.aisle}` : c.near ? NEAR_WORD[c.near] : '';
      const head = [what, where].filter(Boolean).join(' ') + (c.n && c.n > 1 ? ` (${ordinal(c.n)})` : '');
      return c.temp ? `${cold(c.temp)}${head[0].toLowerCase()}${head.slice(1)}` : head;
    }
    case 'dept': return deptOf(c.dept).name;
    case 'freezer': return c.aisle ? withDetail(`Freezer, aisle ${c.aisle}`, c.side, c.pos) : 'Freezer wall';
    case 'endcap': return `End of aisle ${c.aisle} (${c.end})`;
    case 'display': return c.aisle ? `Display near aisle ${c.aisle}` : c.dept ? `Display in ${deptOf(c.dept).name}` : 'Display';
    case 'checkout': return 'Checkout';
  }
}

/**
 * Where a clue falls in a typical walk round a store, for sorting a list
 * with no map: front departments, then the aisles in number order (front
 * end-caps, front, middle, back, back end-caps), then the back and side
 * departments, then checkout.
 */
const FRONT: Partial<Record<Dept, number>> = { produce: 0, floral: 1, bakery: 2, deli: 3 };
const BACK: Partial<Record<Dept, number>> = { meat: 9000, seafood: 9001, dairy: 9002, frozen: 9003, pharmacy: 9500 };
const deptRank = (d: Dept) => FRONT[d] ?? BACK[d] ?? 9400;
const POS_RANK: Record<AislePos, number> = { front: 2, middle: 4, back: 6 };
/** "aisles 3–5 (front)", "sections D–E", "aisle 4". */
export function acrossWords(a: Across): string {
  const sections = /[A-Z]/i.test(a.from);
  const what = a.from === a.to ? `${sections ? 'section' : 'aisle'} ${a.from}` : `${sections ? 'sections' : 'aisles'} ${a.from}–${a.to}`;
  return a.part ? `${what} (${a.part})` : what;
}
function acrossRank(a: Across): number {
  const n = /[A-Z]/i.test(a.from) ? sectionNumber(a.from.toUpperCase()) : aisleNumber(a.from);
  return Number.isNaN(n) ? 8500 : 100 + n * 10 + (a.part === 'front' ? 2 : a.part === 'back' ? 6 : 4);
}

/** A section's place in order: A=1, B=2…, or its number. */
export function sectionNumber(section: string): number {
  const first = section.split('-')[0];
  if (/^\d+$/.test(first)) return Number(first);
  return [...first].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0);
}
const WALL_ORDER: Record<Wall, number> = { left: 0, back: 1, right: 2, front: 3 };
/** Going round the walls: up the left wall (front first), along the back left to right, down the right wall. */
const partRank = (w: Wall, p?: WallPart) => {
  const along = p === 'front' || p === 'left' ? 0 : p === 'back' || p === 'right' ? 2 : 1;
  return w === 'right' ? 2 - along : along;
};

export function clueRank(c: Clue): number {
  const aisle = (a: string, offset: number) => {
    const n = aisleNumber(a);
    return Number.isNaN(n) ? 8500 : 100 + n * 10 + offset;
  };
  switch (c.kind) {
    case 'aisle':
    case 'freezer':
      return c.aisle ? aisle(c.aisle, POS_RANK[c.pos ?? 'middle']) : 8800;
    case 'endcap': return aisle(c.aisle, c.end === 'front' ? 1 : 7);
    case 'shelf': return 100 + sectionNumber(c.section) * 10 + Math.min(c.shelf ?? 0, 99) / 10;
    // Walls: after the aisles, round from the left wall's front to the right wall's front.
    case 'wall': return 9100 + WALL_ORDER[c.wall] * 10 + partRank(c.wall, c.part);
    case 'open': return c.across ? acrossRank(c.across) : c.aisle ? aisle(c.aisle, 0) : c.near === 'entrance' ? 5 : c.near === 'far' ? 8700 : c.near === 'back' ? 8600 : 4900;
    case 'display': return c.aisle ? aisle(c.aisle, 4) : c.dept ? deptRank(c.dept) + 0.5 : 8900;
    case 'dept': return deptRank(c.dept);
    case 'checkout': return 9999;
  }
}

// ---------------------------------------------------------------------------
// Matching a clue to the map

/** The aisle label for an aisle number ("Aisle 7", "7", "Aisle 12B"). */
export function findAisle(l: StoreLayout, aisle: string): AisleLabel | undefined {
  const want = aisle.trim().toLowerCase().replace(/[^0-9a-z]/g, '').replace(/^0+(?=\d)/, '');
  if (!want) return undefined;
  const re = new RegExp(`(^|[^0-9a-z])0*${want}($|[^0-9a-z])`, 'i');
  return (l.aisles ?? []).find((a) => re.test(a.label.toLowerCase()));
}

/**
 * The shelf on one side of an aisle and how far along it, as seen walking
 * in from the end of the aisle nearest the entrance.
 */
function aisleSpot(l: StoreLayout, a: AisleLabel, side: AisleSide | undefined, along: number, categoryId?: string): string | undefined {
  const vertical = a.h >= a.w;
  // Which end is the front: the one nearer the entrance.
  const ends = vertical
    ? [{ x: a.x + a.w / 2, y: a.y }, { x: a.x + a.w / 2, y: a.y + a.h }]
    : [{ x: a.x, y: a.y + a.h / 2 }, { x: a.x + a.w, y: a.y + a.h / 2 }];
  const dist = (p: Point) => Math.hypot(p.x - l.entrance.x, p.y - l.entrance.y);
  const frontIsStart = dist(ends[0]) <= dist(ends[1]);
  // Walking from the front: the forward direction, and which side is left.
  const forward = frontIsStart ? 1 : -1;
  // Facing +y (down the map) left is +x; facing -y left is -x. Facing +x left is -y; facing -x left is +y.
  const leftIsLow = vertical ? forward < 0 : forward > 0;
  const sides: AisleSide[] = side ? [side] : ['L', 'R'];
  const found: { key: string; shelf: Shelf }[] = [];
  for (const s of sides) {
    const low = (s === 'L') === leftIsLow;
    const across = vertical ? (low ? a.x - 1 : a.x + a.w) : (low ? a.y - 1 : a.y + a.h);
    const t = frontIsStart ? along : 1 - along;
    const target = vertical ? { x: across, y: Math.min(a.y + a.h - 1, Math.floor(a.y + t * a.h)) } : { x: Math.min(a.x + a.w - 1, Math.floor(a.x + t * a.w)), y: across };
    const shelfAt = (q: Point) => l.places.find((p): p is Shelf => {
      if (p.kind !== 'shelf') return false;
      const f = footprint(p);
      return q.x >= f.x && q.x < f.x + f.w && q.y >= f.y && q.y < f.y + f.h;
    });
    // The shelf beside that spot, or (if it falls in a gap, e.g. a cross aisle) the nearest one along the aisle.
    let at = target;
    let shelf = shelfAt(at);
    const run = vertical ? a.h : a.w;
    for (let d = 1; !shelf && d < run; d++) {
      for (const sign of [1, -1]) {
        const q = vertical ? { x: target.x, y: target.y + sign * d } : { x: target.x + sign * d, y: target.y };
        const inside = vertical ? q.y >= a.y && q.y < a.y + a.h : q.x >= a.x && q.x < a.x + a.w;
        const hit = inside ? shelfAt(q) : undefined;
        if (hit) { shelf = hit; at = q; break; }
      }
    }
    if (!shelf) continue;
    const start = shelf.orientation === 'vertical' ? shelf.y : shelf.x;
    const u = ((shelf.orientation === 'vertical' ? at.y : at.x) - start + 0.5) / shelf.length;
    found.push({ key: exactKey(shelf.id, { u, v: 0.5 }), shelf });
  }
  // No side said: the side that stocks its kind of thing, else an aisle shelf rather than a wall (an outer
  // aisle's far side), else the left.
  const wallish = (sh: Shelf) => sh.back !== undefined;
  const pick = found.find((f) => categoryId && stocks(f.shelf.categories, categoryId)) ?? found.find((f) => !wallish(f.shelf)) ?? found[0];
  return pick?.key;
}

const ALONG: Record<AislePos, number> = { front: 0.15, middle: 0.5, back: 0.85 };

/** A place that is this department: named for it, or stocking its categories. */
function findDept(l: StoreLayout, dept: Dept, categoryId?: string): string | undefined {
  const d = deptOf(dept);
  const named = l.places.find((p) => p.label.toLowerCase().includes(d.name.toLowerCase()));
  if (named) return named.id;
  const cats = categoryId && guessDept(categoryId) === dept ? [categoryId, ...d.categories] : d.categories;
  for (const c of cats) {
    const p = stocking(l.places, c)[0];
    if (p) return `${p.id}:${p.categories.includes(c) ? c : topOf(c)}`;
  }
  return undefined;
}

/** The map spot a clue points to in this store, if the map has what it needs (aisle labels, departments). */
export function resolveClue(c: Clue, l: StoreLayout, product?: Pick<Product, 'categoryId'>): string | undefined {
  const inAisle = (aisle: string, side: AisleSide | undefined, along: number) => {
    const a = findAisle(l, aisle);
    return a ? aisleSpot(l, a, side, along, product?.categoryId) : undefined;
  };
  switch (c.kind) {
    case 'aisle': return inAisle(c.aisle, c.side, ALONG[c.pos ?? 'middle']);
    case 'freezer': return c.aisle ? inAisle(c.aisle, c.side, ALONG[c.pos ?? 'middle']) : findDept(l, 'frozen', product?.categoryId);
    case 'endcap': return inAisle(c.aisle, undefined, c.end === 'front' ? 0.02 : 0.98);
    case 'wall': return onWall(l, c.wall, c.part, c.temp, product?.categoryId);
    case 'shelf': return labelledShelf(l, c.code, c.section, c.shelf);
    case 'open': {
      // The map's own table, case or stand for this answer, wherever it was put.
      const own = l.places.find((p) => p.id === `g-open-${islandKey(c)}`);
      if (own) { const f = footprint(own); return nearest({ x: f.x + f.w / 2, y: f.y + f.h / 2 }, [own]); }
      return c.across ? inAcross(l, c.across, c.temp) : c.aisle ? inAisle(c.aisle, undefined, 0.02) : inOpen(l, c.near, c.temp, c.fixture);
    }
    case 'display': return c.aisle ? inAisle(c.aisle, undefined, 0.5) : c.dept ? findDept(l, c.dept, product?.categoryId) : undefined;
    case 'dept': return findDept(l, c.dept, product?.categoryId);
    case 'checkout': return l.places.find((p) => /checkout/i.test(p.label))?.id;
  }
}

// ---------------------------------------------------------------------------
// Walls and open floor, as you face into the store from the entrance

/**
 * The store seen from the entrance. Every map is drawn the same way round:
 * the top is the back of the store and the bottom line is the front. The
 * outermost places on the left, right and top are the walls.
 * `toMap(u, v)` turns "across" (u: 0 left wall → 1 right wall) and "deep"
 * (v: 0 front → 1 back wall) into map squares.
 */
export function storeFrame(l: StoreLayout) {
  const boxes = l.places.map(footprint);
  const bx = boxes.length ? Math.min(...boxes.map((r) => r.x)) : 0;
  const by = boxes.length ? Math.min(...boxes.map((r) => r.y)) : 0;
  const bw = boxes.length ? Math.max(...boxes.map((r) => r.x + r.w)) - bx : l.width;
  // Deep runs from the front line (the bottom of the map) to the back wall.
  const bh = l.height - by;
  const toMap = (u: number, v: number): Point => ({ x: bx + u * bw, y: by + (1 - v) * bh });
  const toStore = (p: Point) => ({ u: bw ? (p.x - bx) / bw : 0.5, v: bh ? 1 - (p.y - by) / bh : 0.5 });
  /** How far (squares) a rectangle is from a wall: the outermost places on that side. */
  const fromWall = (r: Rect, wall: Wall) => {
    if (wall === 'left') return r.x - bx;
    if (wall === 'right') return bx + bw - (r.x + r.w);
    if (wall === 'front') return l.height - (r.y + r.h);
    return r.y - by;
  };
  return { front: 'bottom' as const, toMap, toStore, fromWall };
}

/** Where on a wall a part is, in store terms (u across, v deep). */
function wallTarget(wall: Wall, part?: WallPart): { u: number; v: number } {
  const along = part === 'front' || part === 'left' ? 0.2 : part === 'back' || part === 'right' ? 0.8 : 0.5;
  if (wall === 'left') return { u: 0, v: along };
  if (wall === 'right') return { u: 1, v: along };
  if (wall === 'front') return { u: along, v: 0 };
  return { u: along, v: 1 };
}

/** Squares from a point to the nearest square of a rectangle. */
const gap = (p: Point, r: Rect) => Math.hypot(Math.max(r.x - p.x, 0, p.x - (r.x + r.w)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));
/** Prefer a matching fridge/freezer; anything else costs extra. */
const tempCost = (p: Place, t?: Temp) => (t && p.temp !== t ? 25 : 0);
/** Places within this many squares of a wall are "along" it. */
export const WALL_REACH = 6;

function nearest(target: Point, places: Place[], t?: Temp): string | undefined {
  let best: Place | undefined;
  let bestCost = Infinity;
  for (const p of places) {
    const cost = gap(target, footprint(p)) + tempCost(p, t);
    if (cost < bestCost) { best = p; bestCost = cost; }
  }
  if (!best) return undefined;
  const f = footprint(best);
  const x = Math.max(f.x, Math.min(f.x + f.w, target.x));
  const y = Math.max(f.y, Math.min(f.y + f.h, target.y));
  return exactKey(best.id, exactSpotAt(best, x, y));
}

/** The place along a wall nearest the part said (a matching fridge or freezer if there is one). */
function onWall(l: StoreLayout, wall: Wall, part?: WallPart, t?: Temp, categoryId?: string): string | undefined {
  const frame = storeFrame(l);
  const tgt = wallTarget(wall, part);
  const all = l.places.filter((p) => frame.fromWall(footprint(p), wall) <= WALL_REACH && !/checkout/i.test(p.label));
  // Along that wall, the part that stocks its kind of thing (Bakery for bread), if there is one.
  const there = categoryId ? stocking(all, categoryId) : [];
  const along = there.length ? there : all;
  return nearest(frame.toMap(tgt.u, tgt.v), along, t);
}

/** A table, case or stand out on the floor (not along a wall) nearest the spot said. */
/** A table, stand, display or bin: holds a few things this week, not where their kind lives. */
export function isDisplay(p: Pick<Place, 'id' | 'label'>): boolean {
  return p.id.startsWith('g-open-') || /\b(table|stand|display|end ?cap|bin)s?\b/i.test(p.label);
}

function inOpen(l: StoreLayout, near?: OpenNear, t?: Temp, fixture?: string): string | undefined {
  const frame = storeFrame(l);
  const door = frame.toStore(l.entrance);
  const target = near === 'entrance' ? frame.toMap(door.u, 0.15)
    : near === 'far' ? frame.toMap(1 - door.u, 0.15)
      : near === 'back' ? frame.toMap(0.5, 0.9)
      : frame.toMap(0.5, 0.5);
  const walls: Wall[] = ['left', 'back', 'right'];
  const open = l.places.filter((p) => {
    const f = footprint(p);
    const short = p.kind === 'area' || p.length <= 8;
    if (/checkout/i.test(p.label)) return false;
    // A table or stand drawn by hand counts wherever it is (it may be what sets the store's edge).
    return (short && walls.every((w) => frame.fromWall(f, w) > 3)) || (!p.id.startsWith('g-') && isDisplay(p));
  });
  // Said to be a table or stand: one drawn by hand first.
  const displays = fixture ? open.filter((p) => !p.id.startsWith('g-') && isDisplay(p)) : [];
  return (displays.length ? nearest(target, displays, t) : undefined) ?? nearest(target, open, t);
}

/**
 * A shelf by its label ("B12"): the place with that label, or else the
 * nearest-numbered shelf of the same section that's on the map.
 */
function labelledShelf(l: StoreLayout, code: string, section: string, shelf?: number): string | undefined {
  const norm = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const want = norm(code);
  const exact = l.places.find((p) => norm(p.label) === want);
  const centre = (p: Place) => exactKey(p.id, p.kind === 'shelf' ? { u: 0.5, v: 0.5 } : { u: 0.5, v: 0.5 });
  if (exact) return centre(exact);
  if (shelf === undefined) return undefined;
  const sec = norm(section);
  const same = l.places
    .map((p) => ({ p, m: /^([A-Z]+|\d+)(\d+)$/.exec(norm(p.label)) }))
    .filter((x) => x.m && x.m[1] === sec)
    .sort((a, b) => Math.abs(Number(a.m![2]) - shelf) - Math.abs(Number(b.m![2]) - shelf));
  return same[0] ? centre(same[0].p) : undefined;
}

/**
 * Where an "across aisles 3–5" area is on the map: the shelves of those
 * aisles (or sections), at the part said (front = the end nearer the
 * front of the store). Undefined if the map has none of them yet.
 */
export function acrossRect(l: StoreLayout, a: Across): Rect | undefined {
  const sections = /[A-Z]/i.test(a.from);
  const lo = sections ? sectionNumber(a.from.toUpperCase()) : aisleNumber(a.from);
  const hi = sections ? sectionNumber(a.to.toUpperCase()) : aisleNumber(a.to);
  const shelves = l.places.filter((p): p is Shelf => {
    if (p.kind !== 'shelf') return false;
    const m = sections ? /^g-sec-(.+)-\d+$/.exec(p.id) : /^g-shelf-(.+)-[LR]$/.exec(p.id);
    if (!m) return false;
    const n = sections ? sectionNumber(m[1]) : aisleNumber(m[1]);
    return n >= Math.min(lo, hi) && n <= Math.max(lo, hi);
  });
  if (!shelves.length) return undefined;
  const rs = shelves.map(footprint);
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  const w = Math.max(...rs.map((r) => r.x + r.w)) - x;
  const h = Math.max(...rs.map((r) => r.y + r.h)) - y;
  const upright = shelves.filter((s) => s.orientation === 'vertical').length * 2 >= shelves.length;
  // A third of the way along the shelves (at least 3 squares), at the part said.
  const run = upright ? h : w;
  const len = Math.max(3, Math.round(run / 3));
  const at = a.part === 'back' ? 0 : a.part === 'front' ? run - len : Math.round((run - len) / 2);
  return upright ? { x, y: y + at, w, h: len } : { x: x + (run - len - at), y, w: len, h };
}

function inAcross(l: StoreLayout, a: Across, t?: Temp): string | undefined {
  const r = acrossRect(l, a);
  if (!r) return undefined;
  const target = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  return nearest(target, l.places.filter((p) => p.kind === 'area'), t);
}

/** Aisle numbers used in this store's clues, most used first (for quick picks). */
export function aislesUsed(products: Product[], layoutId: string): string[] {
  const n = new Map<string, number>();
  for (const p of products) {
    const c = p.clues?.[layoutId];
    const a = c && 'aisle' in c ? c.aisle : undefined;
    if (a) n.set(a, (n.get(a) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || aisleNumber(a[0]) - aisleNumber(b[0])).map(([a]) => a);
}

// ---------------------------------------------------------------------------
// Typical store order (no answers yet)

/** Centre-store categories in the order a typical supermarket's aisles run. */

/**
 * Where a category usually is in a walk round a store, on the same scale as
 * clueRank: departments in their usual place, centre-store categories after
 * any numbered aisles (we don't know their numbers) but before the back
 * departments. Unknown categories go just before the back.
 */
export function typicalRank(categoryId: string): number {
  const dept = guessDept(categoryId);
  if (dept) return deptRank(dept);
  // Centre-store aisles in the taxonomy's walking order (Breakfast … Pet Supplies); others after them.
  return 5000 + Math.min(orderOf(categoryId) / 10, 300);
}
