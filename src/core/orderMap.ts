import type { Catalog } from './catalog';
import { DEPTS, aisleNumber, guessDept } from './clues';
import type { SectionModel, StoreModel } from './generate';
import { TAXONOMY_NAMES } from './taxonomy';
import type { Trip } from './trips';
import type { Dept, MainWall, Product, StoreLayout } from './types';

/**
 * The autobuild: where sections go, from the order items were checked off.
 * It never asks. A clue, a saved spot, a template seed, or a locked shelf
 * already accounts for a category, and that placement is left alone.
 *
 * Trips are an undirected graph (an edge each time two sections are checked
 * one after the other). The order is the heaviest path. Sibling subcategories
 * collapse into their parent when nothing else sits between them, and stay
 * apart when it does (soda beside water is one section; soda, then snacks,
 * then water is two). A section with three strong neighbors grows a new aisle.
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

  const graph = buildGraph(visits);
  const prior = priorKeys(layout, catalog);
  const { path, branches } = walkPath(graph, prior);
  const pin = pinFrozen(path, visits);
  const pathGroups = markSplits(collapse(path, visits, names, catalog), catalog);
  const branchGroups = branches.map((chain) => markSplits(collapse(chain, visits, names, catalog), catalog));
  const authored = authoredIds(base, layout);

  const model = cloneModel(base);
  let changed = false;
  const wallGroups = [...pathGroups, ...branchGroups.flat()].filter((g) => onWall(g, pin));
  for (const section of wallSections(wallGroups, pathGroups, pin)) {
    if (section.dept && authored.has(`dept:${section.dept}`)) continue;
    if (model.sections.some((s) => s.key === section.key)) continue;
    model.sections.push(section);
    if (section.dept && !model.depts.includes(section.dept)) model.depts.push(section.dept);
    changed = true;
  }

  const runs = aisleRuns(pathGroups, branchGroups, pin);
  const itemAt: Record<string, string> = {};
  runs.forEach((run, index) => {
    const label = String(index + 1);
    const walkCats = run.flatMap((g) => stockOf(g, pin, authored, catalog));
    if (!walkCats.length && !run.some((g) => g.productIds.length)) return;
    const existed = model.aisles.some((a) => a.label === label);
    const aisle = ensureAisle(model, label);
    if (!existed) changed = true;
    const order = shelfOrder(walkCats, index);
    let added = false;
    for (const categoryId of order) {
      if (aisle.either.some((e) => e.categoryId === categoryId)) continue;
      if (aisle.sides.L.some((e) => e.categoryId === categoryId) || aisle.sides.R.some((e) => e.categoryId === categoryId)) continue;
      aisle.either.push({ categoryId, pos: 'middle' });
      added = true;
    }
    if (added) {
      aisle.seen = true;
      changed = true;
    }
    if (run.some((g) => g.dept === 'frozen')) aisle.freezer = true;
    Object.assign(itemAt, spotsFor(run, order, label));
  });
  // An item checked only between wall sections sits on the wall beside them.
  for (const g of pathGroups) {
    if (!g.productIds.length || runs.some((run) => run.includes(g))) continue;
    const host = nearestDept(pathGroups, g);
    if (!host) continue;
    for (const id of g.productIds) itemAt[id] = `g-dept-${host}@0.5,0.5`;
  }

  const learned = changed || Object.keys(itemAt).length > 0;
  const notice = learned ? describeNew(pathGroups, branchGroups, runs, layout) : undefined;
  const stamp = learned ? JSON.stringify({
    a: model.aisles.map((a) => [a.label, a.either.map((e) => e.categoryId), a.freezer ? 1 : 0]),
    s: model.sections.map((s) => [s.key, s.wall ?? '', s.along ?? '']),
    i: itemAt,
  }) : undefined;
  return { model: changed ? model : base, changed, itemAt, ...(notice && { notice }), ...(stamp && { stamp }), picks };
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

function buildGraph(visits: string[][]) {
  const edge = new Map<string, Map<string, number>>();
  const first = new Map<string, number>();
  const nodes = new Set<string>();
  const link = (a: string, b: string) => {
    if (a === b) return;
    for (const [x, y] of [[a, b], [b, a]] as const) {
      let row = edge.get(x);
      if (!row) edge.set(x, (row = new Map()));
      row.set(y, (row.get(y) ?? 0) + 1);
    }
  };
  for (const visit of visits) {
    first.set(visit[0], (first.get(visit[0]) ?? 0) + 1);
    for (const key of visit) nodes.add(key);
    for (let i = 1; i < visit.length; i++) link(visit[i - 1], visit[i]);
  }
  return { edge, first, nodes: [...nodes] };
}

function weight(edge: Map<string, Map<string, number>>, a: string, b: string) {
  return edge.get(a)?.get(b) ?? 0;
}

/** Ties keep the order already on the map, then a stable id order. */
function tie(prior: string[]) {
  return (a: string, b: string) => {
    const ia = prior.indexOf(a);
    const ib = prior.indexOf(b);
    return (ia < 0 ? 100000 : ia) - (ib < 0 ? 100000 : ib) || a.localeCompare(b);
  };
}

function strongNeighbors(id: string, edge: Map<string, Map<string, number>>): string[] {
  const row = [...(edge.get(id)?.entries() ?? [])];
  if (!row.length) return [];
  const max = Math.max(...row.map(([, w]) => w));
  return row.filter(([, w]) => w >= 2 || w * 2 >= max).map(([n]) => n);
}

/**
 * Heaviest path. A leftover chain becomes a new aisle only when it branches
 * off a section that already has three strong neighbors and it is not just
 * the next section visited in the other order (a swap stays on the same aisle).
 */
function walkPath(graph: ReturnType<typeof buildGraph>, prior: string[]) {
  const { edge, first, nodes } = graph;
  if (!nodes.length) return { path: [] as string[], branches: [] as string[][] };
  const unused = new Set(nodes);
  const order = tie(prior);
  const start = [...nodes].sort((a, b) => (first.get(b) ?? 0) - (first.get(a) ?? 0) || order(a, b))[0];
  const path = [start];
  unused.delete(start);
  const step = (from: string) => {
    const nexts = [...(edge.get(from)?.entries() ?? [])].filter(([n]) => unused.has(n));
    nexts.sort((a, b) => b[1] - a[1] || order(a[0], b[0]));
    return nexts[0]?.[0];
  };
  for (;;) {
    const n = step(path[path.length - 1]);
    if (!n) break;
    path.push(n);
    unused.delete(n);
  }
  const branches: string[][] = [];
  while (unused.size) {
    let best: { n: string; w: number; at: string } | undefined;
    for (const n of unused) {
      for (const at of path) {
        const w = weight(edge, n, at);
        if (w <= 0) continue;
        if (!best || w > best.w || (w === best.w && order(n, best.n) < 0)) best = { n, w, at };
      }
    }
    if (!best) {
      const n = [...unused].sort(order)[0];
      path.push(n);
      unused.delete(n);
      continue;
    }
    const chain = [best.n];
    unused.delete(best.n);
    for (;;) {
      const n = step(chain[chain.length - 1]);
      if (!n) break;
      chain.push(n);
      unused.delete(n);
    }
    const at = path.indexOf(best.at);
    const succ = path[at + 1];
    const swap = !!succ && chain.some((n) => weight(edge, n, succ) > 0);
    if (!swap && strongNeighbors(best.at, edge).length >= 3) branches.push(chain);
    else path.splice(at + 1, 0, ...chain);
  }
  return { path, branches };
}

/** Frozen is the last wall section when it ends the walk. A freezer in the middle of the trips stays an aisle. */
function pinFrozen(path: string[], visits: string[][]): boolean {
  const idx = path.indexOf(FROZEN);
  if (idx < 0) return false;
  const end = idx === path.length - 1;
  const lastQuarter = path.length > 1 && idx / (path.length - 1) >= 0.75;
  if (!end && !lastQuarter) return false;
  let withIt = 0;
  let after = 0;
  for (const visit of visits) {
    const i = visit.indexOf(FROZEN);
    if (i < 0) continue;
    withIt++;
    if (i < visit.length - 1) after++;
  }
  if (withIt > 0 && after * 2 > withIt) return false;
  return true;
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

function onWall(g: Group, pin: boolean): boolean {
  if (!g.dept) return false;
  if (g.dept === 'frozen') return pin;
  return true;
}

/** Interior runs, in walk order. The first is aisle 1. Each branch is the next aisle. */
function aisleRuns(path: Group[], branches: Group[][], pin: boolean): Group[][] {
  const runs: Group[][] = [];
  const main = path.filter((g) => !onWall(g, pin));
  if (main.some((g) => stockable(g, pin) || g.productIds.length)) runs.push(main);
  for (const branch of branches) {
    const interior = branch.filter((g) => !onWall(g, pin));
    if (interior.some((g) => stockable(g, pin) || g.productIds.length)) runs.push(interior);
  }
  return runs;
}

function stockable(g: Group, pin: boolean): boolean {
  return g.categories.length > 0 && !onWall(g, pin);
}

function wallSections(groups: Group[], path: Group[], pin: boolean): SectionModel[] {
  const buckets: Record<MainWall, Group[]> = { right: [], back: [], left: [] };
  const seen = new Set<string>();
  for (const g of groups) {
    if (!g.dept || seen.has(g.dept) || !onWall(g, pin)) continue;
    seen.add(g.dept);
    buckets[whichWall(g, path, pin)].push(g);
  }
  const out: SectionModel[] = [];
  for (const wall of ['right', 'back', 'left'] as const) {
    buckets[wall].forEach((g, i, list) => {
      const aloneFrozen = list.length === 1 && wall === 'left' && g.dept === 'frozen';
      // One early department sits near the door. Frozen, last, sits at the far end of the left wall.
      const along = aloneFrozen ? 0.85 : list.length === 1 && wall === 'right' ? 0.15 : (i + 0.5) / list.length;
      out.push({
        key: g.dept!,
        dept: g.dept,
        wall,
        along,
        count: 1,
        categories: [],
      });
    });
  }
  return out;
}

function whichWall(g: Group, path: Group[], pin: boolean): MainWall {
  if (g.dept === 'frozen' && pin) return 'left';
  const interior = path.map((group, i) => (!onWall(group, pin) && stockable(group, pin) ? i : -1)).filter((i) => i >= 0);
  const idx = path.indexOf(g);
  if (!interior.length) {
    const depts = path.filter((group) => group.dept && onWall(group, pin));
    const at = Math.max(0, depts.indexOf(g));
    const t = depts.length <= 1 ? 0 : at / (depts.length - 1);
    return t < 0.34 ? 'right' : t < 0.67 ? 'back' : 'left';
  }
  const first = interior[0];
  const last = interior[interior.length - 1];
  if (idx < first) return 'right';
  if (idx > last) return 'back';
  return idx <= (first + last) / 2 ? 'right' : 'back';
}

/** Aisle 1 is walked front to back, so the shelf (back of the store first) is the reverse. The next aisle meets it at the back. */
function shelfOrder(walk: string[], aisleIndex: number): string[] {
  const unique = [...new Set(walk)];
  return aisleIndex % 2 === 0 ? unique.reverse() : unique;
}

function stockOf(g: Group, pin: boolean, authored: Set<string>, catalog: Catalog): string[] {
  if (!stockable(g, pin)) return [];
  return g.categories.filter((id) => !authored.has(id) && !parentTaken(id, authored, catalog));
}

function parentTaken(id: string, authored: Set<string>, catalog: Catalog): boolean {
  const parent = catalog.parentOf(id);
  return !!parent && authored.has(parent);
}

function spotsFor(run: Group[], shelfCats: string[], label: string): Record<string, string> {
  const out: Record<string, string> = {};
  const place = `g-shelf-${label}-L`;
  for (let i = 0; i < run.length; i++) {
    const g = run[i];
    if (!g.productIds.length) continue;
    const prev = [...run.slice(0, i)].reverse().find((other) => other.categories.length)?.categories[0];
    const next = run.slice(i + 1).find((other) => other.categories.length)?.categories[0];
    const u = uBetween(shelfCats, prev, next);
    for (const id of g.productIds) out[id] = `${place}@${u},0.5`;
  }
  return out;
}

function uBetween(cats: string[], before: string | undefined, after: string | undefined): number {
  const n = Math.max(cats.length, 1);
  const at = (id?: string) => {
    const i = id ? cats.indexOf(id) : -1;
    return i < 0 ? undefined : (i + 0.5) / n;
  };
  const ub = at(before);
  const ua = at(after);
  const u = ub !== undefined && ua !== undefined ? (ub + ua) / 2 : ub !== undefined ? Math.min(0.95, ub + 0.5 / n) : ua !== undefined ? Math.max(0.05, ua - 0.5 / n) : 0.5;
  return Math.round(u * 100) / 100;
}

function nearestDept(path: Group[], item: Group): Dept | undefined {
  const i = path.indexOf(item);
  for (let step = 1; step < path.length; step++) {
    const prev = path[i - step];
    const next = path[i + step];
    if (prev?.dept) return prev.dept;
    if (next?.dept) return next.dept;
  }
  return undefined;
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

function describeNew(path: Group[], branches: Group[][], runs: Group[][], layout: StoreLayout): string | undefined {
  const groups = [...path, ...branches.flat()];
  const where = (id: string) => layout.places.find((p) => p.categories.includes(id));
  const moved = groups.filter((g) => {
    if (g.dept) {
      const ids = DEPTS.find((d) => d.id === g.dept)?.categories ?? [];
      return !layout.places.some((p) => p.id === `g-dept-${g.dept}` || ids.some((id) => p.categories.includes(id)));
    }
    if (!g.categories.length) return g.productIds.some((id) => layout.gen?.itemAt?.[id] === undefined);
    const aisle = runs.findIndex((run) => run.includes(g));
    return g.categories.some((id) => {
      const place = where(id);
      if (!place) return true;
      return aisle >= 0 && !place.id.startsWith(`g-shelf-${aisle + 1}-`);
    });
  });
  const fresh = moved.filter((g) => g.categories.length || g.dept);
  if (!fresh.length) {
    const item = moved.find((g) => g.productIds.length);
    return item ? `${item.name} is now on the map` : undefined;
  }
  const split = fresh.find((g) => g.split);
  if (split) return `${split.name} is its own section`;
  const g = fresh[0];
  const aisle = runs.findIndex((run) => run.includes(g));
  if (aisle > 0) return `${g.name} is now on aisle ${aisle + 1}`;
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

function priorKeys(layout: StoreLayout, catalog: Catalog): string[] {
  const keys: string[] = [];
  const add = (id: string) => {
    const dept = guessDept(id);
    const key = dept ? `dept:${dept}` : catalog.parentOf(id) ? `sub:${id}` : `cat:${id}`;
    if (!keys.includes(key)) keys.push(key);
  };
  // Aisle shelves are stored back-of-store first on aisle 1, 3, … The walk that produced them is the reverse.
  // Using that walk (not the shelf's y) keeps a tie from flipping the next time the map is drawn.
  const shelves = layout.places.filter((p) => /^g-shelf-\d+-L$/.test(p.id));
  shelves.sort((a, b) => aisleNumber(a.id.replace(/\D/g, '')) - aisleNumber(b.id.replace(/\D/g, '')));
  for (const shelf of shelves) {
    const n = Number(/^g-shelf-(\d+)-L$/.exec(shelf.id)?.[1] ?? 0);
    const cats = n % 2 === 1 ? [...shelf.categories].reverse() : shelf.categories;
    for (const id of cats) add(id);
  }
  const depts = layout.places.filter((p) => /^g-dept-/.test(p.id));
  const right = depts.filter((p) => p.kind === 'shelf' && p.orientation === 'vertical' && p.x > layout.width / 2).sort((a, b) => b.y - a.y);
  const back = depts.filter((p) => p.kind === 'shelf' && p.orientation === 'horizontal').sort((a, b) => a.x - b.x);
  const left = depts.filter((p) => p.kind === 'shelf' && p.orientation === 'vertical' && p.x <= layout.width / 2).sort((a, b) => a.y - b.y);
  for (const place of [...right, ...back, ...left]) for (const id of place.categories) add(id);
  return keys;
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
    })),
    blocks: base.blocks.map((b) => ({ ...b, shelves: { ...b.shelves }, seenShelves: [...b.seenShelves] })),
    islands: base.islands.map((i) => ({ ...i, categories: [...i.categories] })),
  };
}
