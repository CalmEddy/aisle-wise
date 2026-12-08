import type { Catalog } from './catalog';
import { DEPTS, aisleNumber, guessDept } from './clues';
import type { StoreModel } from './generate';
import { TAXONOMY_NAMES } from './taxonomy';
import type { Trip } from './trips';
import type { Dept, Product, StoreLayout } from './types';

/**
 * The autobuild: where sections go, from the order items were checked off.
 * It never asks. A clue, a saved spot, a template seed, or a locked shelf
 * already accounts for a category, and that placement is left alone.
 *
 * Each trip is a directed walk. A section the list already has stays; a new
 * one is inserted only into a gap that walk actually crossed. Sections take
 * shelf faces in that order (left side, then the facing side, then the next
 * aisle). The faces past the last known section stay empty. A face both
 * neighbors have walked the same way twice stays put.
 *
 * Sibling subcategories collapse into their parent when nothing else sits
 * between them, and stay apart when it does.
 */

export interface TripBuild {
  /** The clue model, plus any sections the trips place that nothing else has. */
  model: StoreModel;
  /** True when `model` is not the clue model. */
  changed: boolean;
  /** `productId` → `placeId@u,v` for items with no category. */
  itemAt: Record<string, string>;
  /** Set when the current map does not yet show what the trips imply. */
  notice?: string;
  /** Stable while the trips imply the same sections. */
  stamp?: string;
  picks: number;
}

interface Group {
  keys: string[];
  dept?: Dept;
  categories: string[];
  productIds: string[];
  name: string;
  /** A subcategory kept apart from a sibling. */
  split: boolean;
}

const FROZEN = 'dept:frozen';

/** Nothing learned: the clue model, untouched. */
const untouched = (model: StoreModel, picks = 0): TripBuild => ({ model, changed: false, itemAt: {}, picks });

/** What the trips at this store add to a clue model. */
export function applyTrips(base: StoreModel, layout: StoreLayout, products: Product[], trips: Trip[], catalog: Catalog): TripBuild {
  const { visits, picks, names } = visitsOf(trips, layout.id, products, catalog);
  if (!visits.length) return untouched(base, picks);

  const { seqs, groups } = sequencesOf(visits, names, catalog);
  const counts = beforeCount(seqs);
  const support = faceSupport(seqs, counts);
  const authored = authoredIds(base, layout);
  const learnable = [...groups.keys()].filter((id) => drawable(groups.get(id)!, authored, catalog));
  const aisleCount = Math.max(1, base.aisles.filter((a) => !Number.isNaN(aisleNumber(a.label))).length);
  const pin = frozenLast(seqs);
  const { line, roles } = layoutLine(seqs, counts, support, pin, groups, new Set(learnable));
  const table = faceTable(aisleCount, sideWalls(layout, base));
  const faces = assignFaces(line, roles, support, counts, table, pin);

  const model = cloneModel(base);
  let changed = false;
  const itemAt: Record<string, string> = {};
  for (const id of learnable) {
    const g = groups.get(id)!;
    const face = faces.get(id);
    if (face === undefined) continue;
    const { aisle, side } = decodeFace(face, table);
    const cats = stockOf(g, authored, catalog);
    if (cats.length) {
      const existed = model.aisles.some((a) => a.label === String(aisle));
      const row = ensureAisle(model, String(aisle));
      if (!existed) changed = true;
      let added = false;
      for (const categoryId of cats) {
        if (row.sides[side].some((e) => e.categoryId === categoryId)) continue;
        if (row.sides[side === 'L' ? 'R' : 'L'].some((e) => e.categoryId === categoryId)) continue;
        if (row.either.some((e) => e.categoryId === categoryId)) continue;
        row.sides[side].push({ categoryId, pos: 'middle' });
        added = true;
      }
      if (added) changed = true;
      const sure = (support.get(id) ?? 0) >= 1;
      if (sure) {
        row.seen = true;
        row.provisional = row.provisional?.filter((s) => s !== side);
        if (!row.provisional?.length) delete row.provisional;
      } else {
        if (!existed) row.seen = false;
        row.provisional = [...new Set([...(row.provisional ?? []), side])];
      }
      if (g.dept === 'frozen') row.freezer = true;
    }
    if (g.productIds.length && !cats.length) {
      for (const pid of g.productIds) itemAt[pid] = `g-shelf-${aisle}-${side}@0.5,0.5`;
    }
  }

  const learned = changed || Object.keys(itemAt).length > 0;
  const notice = learned ? describeNew(groups, faces, layout, table) : undefined;
  const stamp = learned ? JSON.stringify({
    a: model.aisles.map((a) => [a.label, a.sides.L.map((e) => e.categoryId), a.sides.R.map((e) => e.categoryId), a.freezer ? 1 : 0, a.seen ? 1 : 0]),
    i: itemAt,
  }) : undefined;
  return { model: changed ? model : base, changed, itemAt, ...(notice && { notice }), ...(stamp && { stamp }), picks };
}

type Role = 'stride' | 'insert' | 'loose';

function groupId(g: Group, catalog: Catalog): string {
  if (g.dept) return `dept:${g.dept}`;
  if (g.keys.length === 1) return g.keys[0];
  const parent = g.keys.map((key) => siblingParent(key, catalog)).find((p): p is string => !!p);
  return parent ? `cat:${parent}` : g.keys[0];
}

/** One directed walk per trip, and the section each id names. */
function sequencesOf(visits: string[][], names: Map<string, string>, catalog: Catalog) {
  const groups = new Map<string, Group>();
  const seqs: string[][] = [];
  for (const visit of visits) {
    const collapsed = markSplits(collapse(visit, visits, names, catalog), catalog);
    const ids: string[] = [];
    for (const g of collapsed) {
      const id = groupId(g, catalog);
      const prev = groups.get(id);
      if (!prev) groups.set(id, { ...g, keys: [...g.keys], categories: [...g.categories], productIds: [...g.productIds] });
      else {
        prev.keys = [...new Set([...prev.keys, ...g.keys])];
        prev.categories = [...new Set([...prev.categories, ...g.categories])];
        prev.productIds = [...new Set([...prev.productIds, ...g.productIds])];
        prev.split = prev.split || g.split;
        if (!prev.dept && g.dept) prev.dept = g.dept;
        if (g.name && prev.name === prev.keys[0]) prev.name = g.name;
      }
      if (ids[ids.length - 1] !== id) ids.push(id);
    }
    if (ids.length) seqs.push(ids);
  }
  return { seqs, groups };
}

function beforeCount(seqs: string[][]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const seq of seqs) {
    for (let i = 0; i < seq.length; i++) {
      for (let j = i + 1; j < seq.length; j++) {
        const key = `${seq[i]}\0${seq[j]}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}

/** True when more walks put `a` before `b` than the other way. A tie leaves them unordered. */
function before(counts: Map<string, number>, a: string, b: string): boolean {
  return (counts.get(`${a}\0${b}`) ?? 0) > (counts.get(`${b}\0${a}`) ?? 0);
}

/** A known section could still sit between these two: no walk has ordered it outside the span. */
function possiblyBetween(counts: Map<string, number>, left: string, right: string, other: string, ids: string[]): boolean {
  if (other === left || other === right || !ids.includes(other)) return false;
  if (before(counts, other, left) || before(counts, right, other)) return false;
  return true;
}

/**
 * How many walks have put this section between the same tight neighbors.
 * A span that still has an unordered section inside it (cereal between bread
 * and frozen, with dairy not walked) does not count: the face is not settled.
 */
function faceSupport(seqs: string[][], counts: Map<string, number>): Map<string, number> {
  const ids = [...new Set(seqs.flat())];
  const tally = new Map<string, Map<string, number>>();
  const bump = (id: string, sig: string) => {
    let row = tally.get(id);
    if (!row) tally.set(id, (row = new Map()));
    row.set(sig, (row.get(sig) ?? 0) + 1);
  };
  for (const seq of seqs) {
    seq.forEach((id, i) => {
      const prev = seq[i - 1];
      const next = seq[i + 1];
      if (prev && next) {
        if (ids.some((other) => other !== id && possiblyBetween(counts, prev, next, other, ids))) return;
        bump(id, `${prev}|${next}`);
      } else if (prev) bump(id, `${prev}|>`);
      else if (next) bump(id, `>|${next}`);
    });
  }
  const support = new Map<string, number>();
  for (const [id, row] of tally) support.set(id, Math.max(...row.values()));
  return support;
}

/** Frozen ends the walk often enough to sit at the end of the shelving. */
function frozenLast(seqs: string[][]): boolean {
  let withIt = 0;
  let after = 0;
  for (const seq of seqs) {
    const i = seq.indexOf(FROZEN);
    if (i < 0) continue;
    withIt++;
    if (i < seq.length - 1) after++;
  }
  return withIt > 0 && after * 2 <= withIt;
}

function drawable(g: Group, authored: Set<string>, catalog: Catalog): boolean {
  if (g.productIds.length && !g.categories.length) return true;
  return stockOf(g, authored, catalog).length > 0;
}

/**
 * The shelf order. The first walk is one section per aisle, facing sides left
 * open. A later walk inserts a section only into a gap it crossed, and parks
 * a section with an unobserved neighbor on the next face after the last anchor
 * it did pass. A section walked the same way twice is not the one that moves.
 */
function layoutLine(seqs: string[][], counts: Map<string, number>, support: Map<string, number>, pin: boolean, groups: Map<string, Group>, learnable: Set<string>): { line: string[]; roles: Map<string, Role> } {
  const line: string[] = [];
  const roles = new Map<string, Role>();
  const skip = (id: string) => (pin && id === FROZEN) || !learnable.has(id);
  for (const seq of seqs) {
    for (let i = 0; i < seq.length; i++) {
      const id = seq[i];
      if (skip(id) || line.includes(id)) continue;
      const anchored = (p: string) => line.includes(p) && roles.get(p) !== 'loose';
      const prev = [...seq.slice(0, i)].reverse().find(anchored);
      const next = seq.slice(i + 1).find(anchored);
      const g = groups.get(id);
      const itemOnly = !!g && g.productIds.length > 0 && g.categories.length === 0;
      const consecutive = seq[i - 1] === prev && seq[i + 1] === next && !!prev && !!next;
      if (prev && next && consecutive) {
        const ip = line.indexOf(prev);
        const inn = line.indexOf(next);
        if (ip >= 0 && inn > ip) {
          const between = line.slice(ip + 1, inn);
          const blocked = between.some((x) => roles.get(x) !== 'loose' && !before(counts, x, id) && !before(counts, id, x));
          if (!blocked) {
            let at = ip + 1;
            while (at < inn && before(counts, line[at], id)) at++;
            line.splice(at, 0, id);
            roles.set(id, inn === ip + 1 || itemOnly ? 'insert' : 'stride');
            continue;
          }
        }
      }
      if (itemOnly && prev) {
        line.splice(line.indexOf(prev) + 1, 0, id);
        roles.set(id, 'insert');
        continue;
      }
      if (prev) {
        const ip = line.indexOf(prev);
        const later = line.slice(ip + 1).find((x) => roles.get(x) !== 'loose' && before(counts, id, x));
        if (later) {
          const inn = line.indexOf(later);
          let at = ip + 1;
          while (at < inn && before(counts, line[at], id)) at++;
          line.splice(at, 0, id);
          roles.set(id, 'insert');
          continue;
        }
        const blocked = line.slice(ip + 1).some((x) => roles.get(x) !== 'loose' && !before(counts, x, id) && !before(counts, id, x));
        if (blocked) {
          line.splice(ip + 1, 0, id);
          roles.set(id, 'loose');
          continue;
        }
      }
      line.push(id);
      roles.set(id, 'stride');
    }
  }
  repairLine(line, counts, support);
  return { line, roles };
}

/** How far a section may slide. Settled sections move one step, and only once the contrary walks outnumber the agreeing ones. */
function moveBudget(id: string, other: string, counts: Map<string, number>, support: Map<string, number>): number {
  const sup = support.get(id) ?? 0;
  if (sup >= 2) {
    const agree = counts.get(`${id}\0${other}`) ?? 0;
    const contra = counts.get(`${other}\0${id}`) ?? 0;
    return contra > agree ? 1 : 0;
  }
  return sup === 1 ? 2 : Number.POSITIVE_INFINITY;
}

/** Move the less-supported end of an edge until the line agrees with the walks. A settled section stays. */
function repairLine(line: string[], counts: Map<string, number>, support: Map<string, number>) {
  const sup = (id: string) => support.get(id) ?? 0;
  for (let guard = 0; guard < line.length * line.length; guard++) {
    let moved = false;
    for (let i = 0; i < line.length && !moved; i++) {
      for (let j = i + 1; j < line.length; j++) {
        const a = line[i];
        const b = line[j];
        if (!before(counts, b, a)) continue;
        const budgetA = moveBudget(a, b, counts, support);
        const budgetB = moveBudget(b, a, counts, support);
        if (budgetA === 0 && budgetB === 0) continue;
        if (sup(a) <= sup(b) && budgetA > 0) {
          const dest = Math.min(j, i + budgetA);
          if (dest === i) continue;
          line.splice(i, 1);
          line.splice(dest, 0, a);
        } else if (budgetB > 0) {
          const dest = Math.max(0, j - budgetB);
          if (dest === j) continue;
          line.splice(j, 1);
          line.splice(dest, 0, b);
        } else continue;
        moved = true;
        break;
      }
    }
    if (!moved) return;
  }
}

/**
 * Shelves in walk order. Left side, then the facing side, then the next aisle.
 * A blank store's outer walls take the right side of aisle 1 and the left side of the
 * last aisle, so those faces are not in the list: the shelf between two left sides is
 * the next aisle's right side, and frozen ends on the last shelf that stays.
 */
function faceTable(aisleCount: number, walls: boolean): { aisle: number; side: 'L' | 'R' }[] {
  const faces: { aisle: number; side: 'L' | 'R' }[] = [];
  for (let aisle = 1; aisle <= aisleCount; aisle++) {
    if (!walls) {
      faces.push({ aisle, side: 'L' }, { aisle, side: 'R' });
      continue;
    }
    if (aisle === 1) faces.push({ aisle, side: 'L' });
    else if (aisle === aisleCount) faces.push({ aisle, side: 'R' });
    else faces.push({ aisle, side: 'R' }, { aisle, side: 'L' });
  }
  return faces.length ? faces : [{ aisle: 1, side: 'L' }];
}

function sideWalls(layout: StoreLayout, model: StoreModel): boolean {
  return !!layout.gen?.blank || model.sections.some((s) => s.wall === 'left' || s.wall === 'right');
}

function decodeFace(face: number, table: { aisle: number; side: 'L' | 'R' }[]): { aisle: number; side: 'L' | 'R' } {
  return table[Math.min(face, table.length - 1)] ?? { aisle: 1, side: 'L' };
}

function assignFaces(line: string[], roles: Map<string, Role>, support: Map<string, number>, counts: Map<string, number>, table: { aisle: number; side: 'L' | 'R' }[], pin: boolean): Map<string, number> {
  const maxFace = table.length;
  const placed = new Map<string, number>();
  const used = new Set<number>();
  if (pin) {
    const end = Math.max(0, table.length - 1);
    placed.set(FROZEN, end);
    used.add(end);
  }
  const take = (face: number) => {
    let f = Math.max(0, face);
    while (used.has(f) && f < maxFace) f++;
    if (f >= maxFace) return undefined;
    used.add(f);
    return f;
  };
  const placeOne = (i: number) => {
    const id = line[i];
    if (placed.has(id)) return;
    const placedBefore = [...line.slice(0, i)].reverse().filter((p) => placed.has(p));
    const anchorBefore = placedBefore.find((p) => roles.get(p) !== 'loose');
    const prevFace = placed.get(roles.get(id) === 'stride' ? (anchorBefore ?? placedBefore[0]) : placedBefore[0]);
    const nextFace = line.slice(i + 1).map((n) => placed.get(n)).find((f) => f !== undefined);
    let face: number | undefined;
    if (roles.get(id) === 'insert' && prevFace !== undefined) {
      for (let f = prevFace + 1; f < (nextFace ?? maxFace); f++) {
        if (!used.has(f)) { face = f; used.add(f); break; }
      }
    }
    if (face === undefined && roles.get(id) === 'loose' && prevFace !== undefined) {
      const limit = nextFace ?? (pin ? placed.get(FROZEN)! : maxFace);
      for (let f = prevFace + 1; f < limit; f++) {
        if (!used.has(f)) { face = f; used.add(f); break; }
      }
      // A loose face is not a claim of adjacency. Step off frozen, and off a neighbor the walks have not ordered.
      if (face !== undefined) {
        const flush = [...placed.entries()].some(([other, at]) => Math.abs(at - face!) === 1 && other !== id && !before(counts, id, other) && !before(counts, other, id));
        if (flush && !used.has(face + 1) && face + 1 < limit) {
          used.delete(face);
          face += 1;
          used.add(face);
        }
      }
    }
    if (face === undefined) {
      const stride = prevFace === undefined ? 0 : (prevFace % 2 === 0 ? prevFace + 2 : prevFace + 1);
      const cap = (support.get(id) ?? 0) >= 2 ? stride : stride + ((support.get(id) ?? 0) === 1 ? 2 : maxFace);
      face = take(Math.min(stride, cap));
      if (face !== undefined && face > cap) {
        used.delete(face);
        face = take(stride);
      }
    }
    if (face !== undefined) placed.set(id, face);
  };
  line.forEach((id, i) => { if (roles.get(id) === 'stride') placeOne(i); });
  line.forEach((id, i) => { if (roles.get(id) !== 'stride') placeOne(i); });
  return placed;
}

function visitsOf(trips: Trip[], layoutId: string, products: Product[], catalog: Catalog) {
  const byId = new Map(products.map((p) => [p.id, p]));
  let picks = 0;
  const visits: string[][] = [];
  const names = new Map<string, string>();
  for (const trip of trips) {
    if (trip.layoutId !== layoutId || !trip.picks.length) continue;
    const seq: string[] = [];
    for (const pick of trip.picks) {
      picks++;
      const product = (pick.productId && (byId.get(pick.productId) ?? catalog.productById.get(pick.productId))) || catalog.match(pick.name);
      const key = sectionKey(product, pick.name, catalog);
      if (key.startsWith('item:') && !names.has(key)) names.set(key, product?.name ?? pick.name);
      if (seq[seq.length - 1] !== key) seq.push(key);
    }
    if (seq.length) visits.push(seq);
  }
  return { visits, picks, names };
}

/** Finest section for one item: a wall department, a subcategory, a category, or the item itself. */
function sectionKey(product: Product | undefined, name: string, catalog: Catalog): string {
  const id = product?.categoryId;
  if (!product || !id) return `item:${product?.id ?? name}`;
  const dept = guessDept(id);
  if (dept) return `dept:${dept}`;
  if (catalog.parentOf(id)) return `sub:${id}`;
  return `cat:${id}`;
}

function siblingParent(key: string, catalog: Catalog): string | undefined {
  if (key.startsWith('sub:')) return catalog.parentOf(key.slice(4));
  if (key.startsWith('cat:')) return key.slice(4);
  return undefined;
}

/** Together more often than with something else between them. */
function closerTogether(a: string, b: string, parent: string, visits: string[][], catalog: Catalog): boolean {
  let together = 0;
  let apart = 0;
  for (const visit of visits) {
    const ia = visit.indexOf(a);
    const ib = visit.indexOf(b);
    if (ia < 0 || ib < 0) continue;
    const between = visit.slice(Math.min(ia, ib) + 1, Math.max(ia, ib));
    const foreign = between.some((key) => siblingParent(key, catalog) !== parent);
    if (foreign) apart++;
    else together++;
  }
  return together > apart;
}

function collapse(chain: string[], visits: string[][], names: Map<string, string>, catalog: Catalog): Group[] {
  const out: Group[] = [];
  let i = 0;
  while (i < chain.length) {
    const parent = siblingParent(chain[i], catalog);
    if (!parent) {
      out.push(groupFrom([chain[i]], names, catalog));
      i++;
      continue;
    }
    let j = i + 1;
    while (j < chain.length && siblingParent(chain[j], catalog) === parent) j++;
    const run = chain.slice(i, j);
    let start = 0;
    for (let k = 1; k <= run.length; k++) {
      const cut = k === run.length || !closerTogether(run[k - 1], run[k], parent, visits, catalog);
      if (!cut) continue;
      out.push(groupFrom(run.slice(start, k), names, catalog));
      start = k;
    }
    i = j;
  }
  return out;
}

function groupFrom(keys: string[], names: Map<string, string>, catalog: Catalog): Group {
  const dept = keys[0].startsWith('dept:') ? (keys[0].slice(5) as Dept) : undefined;
  const categories = [...new Set(keys.flatMap(categoriesOf))];
  const parent = keys.map((key) => siblingParent(key, catalog)).find((p): p is string => !!p);
  if (!dept && keys.length > 1 && parent && !categories.includes(parent)) categories.push(parent);
  if (!dept && keys.some((k) => k.startsWith('cat:')) && parent && !categories.includes(parent)) categories.push(parent);
  const productIds = keys.filter((k) => k.startsWith('item:')).map((k) => k.slice(5));
  const name = keys.length === 1 ? (names.get(keys[0]) ?? nameOf(keys[0])) : (TAXONOMY_NAMES.get(parent ?? '') ?? nameOf(keys[0]));
  return { keys, ...(dept && { dept }), categories, productIds, name, split: false };
}

function categoriesOf(key: string): string[] {
  if (key.startsWith('dept:')) return [...(DEPTS.find((d) => d.id === key.slice(5))?.categories ?? [])];
  if (key.startsWith('sub:') || key.startsWith('cat:')) return [key.slice(4)];
  return [];
}

function nameOf(key: string): string {
  if (key.startsWith('dept:')) return DEPTS.find((d) => d.id === key.slice(5))?.name ?? key.slice(5);
  if (key.startsWith('sub:') || key.startsWith('cat:')) return TAXONOMY_NAMES.get(key.slice(4)) ?? key.slice(4);
  return key.slice(5);
}

function markSplits(groups: Group[], catalog: Catalog): Group[] {
  return groups.map((g) => {
    const parent = siblingParent(g.keys[0], catalog);
    const split = g.keys.length === 1 && g.keys[0].startsWith('sub:')
      && !!parent && groups.some((other) => other !== g && other.keys.some((key) => siblingParent(key, catalog) === parent));
    return split ? { ...g, split: true } : g;
  });
}

function stockOf(g: Group, authored: Set<string>, catalog: Catalog): string[] {
  if (g.dept && authored.has(`dept:${g.dept}`)) return [];
  return g.categories.filter((id) => !authored.has(id) && !parentTaken(id, authored, catalog));
}

function parentTaken(id: string, authored: Set<string>, catalog: Catalog): boolean {
  const parent = catalog.parentOf(id);
  return !!parent && authored.has(parent);
}

function ensureAisle(model: StoreModel, label: string) {
  let aisle = model.aisles.find((a) => a.label === label);
  if (!aisle) {
    aisle = { label, seen: true, freezer: false, sides: { L: [], R: [] }, either: [] };
    model.aisles.push(aisle);
    model.aisles.sort((a, b) => aisleNumber(a.label) - aisleNumber(b.label) || a.label.localeCompare(b.label));
  }
  return aisle;
}

function describeNew(groups: Map<string, Group>, faces: Map<string, number>, layout: StoreLayout, table: { aisle: number; side: 'L' | 'R' }[]): string | undefined {
  const moved: Group[] = [];
  for (const [id, g] of groups) {
    const face = faces.get(id);
    if (face === undefined) continue;
    const { aisle, side } = decodeFace(face, table);
    const want = `g-shelf-${aisle}-${side}`;
    if (!g.categories.length) {
      if (g.productIds.some((pid) => layout.gen?.itemAt?.[pid] === undefined)) moved.push(g);
      continue;
    }
    const ids = g.dept ? (DEPTS.find((d) => d.id === g.dept)?.categories ?? g.categories) : g.categories;
    const place = layout.places.find((p) => p.id === want);
    if (!place || ids.some((cid) => !place.categories.includes(cid))) moved.push(g);
  }
  const fresh = moved.filter((g) => g.categories.length || g.dept);
  if (!fresh.length) {
    const item = moved.find((g) => g.productIds.length);
    return item ? `${item.name} is now on the map` : undefined;
  }
  const split = fresh.find((g) => g.split);
  if (split) return `${split.name} is its own section`;
  const g = fresh[0];
  const id = [...groups.entries()].find(([, group]) => group === g)?.[0];
  const face = id ? faces.get(id) : undefined;
  const aisle = face === undefined ? 0 : decodeFace(face, table).aisle;
  if (aisle > 1) return `${g.name} is now on aisle ${aisle}`;
  return `${g.name} is now on the map`;
}

/** Categories and departments a shopper, a clue, or a template seed already placed. Generated shelves the autobuild drew are not in this set, so the trips can revise them. */
function authoredIds(model: StoreModel, layout: StoreLayout): Set<string> {
  const ids = new Set<string>();
  const locked = new Set(layout.gen?.locked ?? []);
  for (const place of layout.places) {
    if (!place.id.startsWith('g-') || locked.has(place.id)) for (const id of place.categories) ids.add(id);
  }
  for (const aisle of model.aisles) {
    for (const side of [...aisle.either, ...aisle.sides.L, ...aisle.sides.R]) ids.add(side.categoryId);
  }
  for (const section of model.sections) {
    if (section.dept) ids.add(`dept:${section.dept}`);
    for (const id of section.categories) ids.add(id);
  }
  for (const block of model.blocks) for (const list of Object.values(block.shelves)) for (const id of list) ids.add(id);
  return ids;
}

function cloneModel(base: StoreModel): StoreModel {
  return {
    ...base,
    depts: [...base.depts],
    sections: base.sections.map((s) => ({ ...s, categories: [...s.categories] })),
    aisles: base.aisles.map((a) => ({
      ...a,
      sides: { L: a.sides.L.map((x) => ({ ...x })), R: a.sides.R.map((x) => ({ ...x })) },
      either: a.either.map((x) => ({ ...x })),
      ...(a.provisional && { provisional: [...a.provisional] }),
    })),
    blocks: base.blocks.map((b) => ({ ...b, shelves: { ...b.shelves }, seenShelves: [...b.seenShelves] })),
    islands: base.islands.map((i) => ({ ...i, categories: [...i.categories] })),
  };
}
