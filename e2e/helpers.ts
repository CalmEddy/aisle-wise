import { expect, type Page } from '@playwright/test';

/** Starts from a clean phone: nothing saved, the Shop tab, plus anything in `data` (localStorage keys without "aw."). */
export async function fresh(page: Page, data: Record<string, unknown> = {}) {
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('aw.view', JSON.stringify('list'));
    localStorage.setItem('aw.swipeHintSeen', 'true');
    localStorage.setItem('aw.gotItHintSeen', 'true');
    for (const [k, v] of Object.entries(d)) localStorage.setItem(`aw.${k}`, JSON.stringify(v));
  }, data);
  await page.reload();
}

/** Opens the main menu (toggle: call again to close it). */
export async function toggleMenu(page: Page) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
}

/** Opens the menu and expands one section (Store, List, View, Sort, Share). The menu stays open. */
export async function menuSection(page: Page, name: 'Store' | 'List' | 'View' | 'Sort' | 'Share' | 'Map & places') {
  if (!(await page.getByRole('region', { name: 'Menu' }).isVisible())) await toggleMenu(page);
  const head = page.locator('.main-menu .menu-head', { hasText: name }).first();
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
}

/** Goes to one of the four places, through the menu. */
export async function goTab(page: Page, tab: 'Shop' | 'Lists' | 'Items' | 'Stores') {
  await toggleMenu(page);
  await page.getByRole('navigation', { name: 'Go to' }).getByRole('button', { name: tab, exact: true }).click();
}

/** Turns on developer-only controls (e.g. the per-item "Forget where" button). */
export async function enableDebug(page: Page) {
  await page.evaluate(() => localStorage.setItem('aw.debug', 'true'));
  await page.reload();
}

/** What the app has saved under a key (without "aw."). */
export function saved<T = any>(page: Page, key: string): Promise<T> {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(`aw.${k}`) ?? 'null'), key);
}

/** Adds items via the on-screen search (Shop) or add sheet (Setup / other lists). */
export async function addItems(page: Page, text: string) {
  const input = page.getByLabel('Item to add').first();
  if (!(await input.isVisible())) {
    await page.getByRole('button', { name: /Add items/ }).first().click();
  }
  await page.getByLabel('Item to add').first().fill(text);
  await page.getByLabel('Item to add').first().press('Enter');
  const done = page.locator('.add-sheet').getByRole('button', { name: 'Done', exact: true });
  if (await done.count()) await done.click();
}

/** A list row by item name. */
export const row = (page: Page, name: string) => page.locator('main .row', { hasText: name }).first();

/** Checks an item off by tapping its checkbox (name is for rename). */
export async function tick(page: Page, name: string) {
  await row(page, name).getByRole('checkbox').click();
}

/** Opens the map editor: Stores tab → Edit map. */
export async function enterBuildMode(page: Page) {
  await goTab(page, 'Stores');
  const region = page.getByRole('region', { name: 'Edit map' });
  if (await region.count()) return;
  await menuSection(page, 'Map & places');
  await page.getByRole('button', { name: 'Edit map', exact: true }).click();
}

/** Opens the editor tool menu (long-press or the top-bar button) and picks a tool by its name. */
export async function pickTool(page: Page, name: string) {
  const menu = page.getByRole('menu', { name: 'Build tools' });
  if (!(await menu.isVisible())) await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await menu.getByRole('button', { name, exact: true }).click();
}

/**
 * Empties a store's map (no shelves, aisles or generated settings), as if it were drawn from nothing,
 * so aisle answers ("where.e2e") or hand-drawing start from a clean floor. The page is reloaded.
 */
export async function emptyMap(page: Page, storeName: string) {
  await page.evaluate((name) => {
    const layouts = JSON.parse(localStorage.getItem('aw.layouts') ?? '[]') as { name: string; gen?: unknown; places: unknown[]; aisles?: unknown[] }[];
    localStorage.setItem('aw.layouts', JSON.stringify(layouts.map((l) => {
      if (!l.name.startsWith(name)) return l;
      const { gen: _g, aisles: _a, ...rest } = l;
      // The size and door of a freshly drawn store.
      return { ...rest, places: [], width: 30, height: 24, entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 } };
    })));
  }, storeName);
  await page.reload();
}

/** Starts a new store right here from the typical supermarket, then empties its map (see emptyMap). */
export async function newStore(page: Page, name: string) {
  await openNewStore(page);
  await page.getByLabel('New store name').fill(name);
  await page.getByRole('button', { name: 'Create typical store' }).click();
  await emptyMap(page, name);
}

/** The text of the toasts showing. */
export async function toastText(page: Page) {
  return (await page.locator('.toast').allInnerTexts()).join(' | ').replace(/\s+/g, ' ');
}

/** Screen point of the middle of grid square (gx, gy) on the map. */
export async function gridPoint(page: Page, gx: number, gy: number) {
  return page.evaluate(([x, y]) => {
    const svg = document.querySelector('svg.map') as SVGSVGElement;
    const q = svg.createSVGPoint();
    q.x = x + 0.5;
    q.y = y + 0.5;
    const r = q.matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, [gx, gy]);
}

/** Taps grid square (gx, gy) on the map. */
export async function tapMap(page: Page, gx: number, gy: number) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const p = await gridPoint(page, gx, gy);
  await page.mouse.click(p.x, p.y);
}

/** Drags on the map from one grid square to another. */
export async function dragMap(page: Page, from: [number, number], to: [number, number]) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const a = await gridPoint(page, ...from);
  const b = await gridPoint(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

/** Fails the test on any uncaught page error. */
export function noPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return () => expect(errors).toEqual([]);
}

/** The map-first "Where was it?" sheet for an item. */
export const placeSheet = (page: Page, name?: string) =>
  page.getByRole('dialog', { name: name ? `Where was ${name}?` : /Where was / });

/** Opens Table, end, or checkout… on the current place sheet (WherePanel). */
export async function openDescribe(page: Page, itemName?: string) {
  await placeSheet(page, itemName).getByRole('button', { name: 'Table, end, or checkout…' }).click();
}

/**
 * Writes a clue onto a saved product and reloads so the map rebuilds.
 * Aisle, wall, and category answers are no longer typed on the Where sheet.
 * With no name, the open "Where was …?" sheet supplies it.
 */
export async function seedClue(page: Page, clue: object, itemName?: string) {
  let name = itemName;
  if (!name) {
    const label = await page.getByRole('dialog', { name: /Where was / }).first().getAttribute('aria-label');
    name = label?.replace(/^Where was /, '').replace(/\?$/, '') ?? '';
  }
  const wrote = await page.evaluate(({ name, clue }) => {
    const products = JSON.parse(localStorage.getItem('aw.products') ?? '[]') as { id: string; name: string; clues?: Record<string, unknown> }[];
    const items = JSON.parse(localStorage.getItem('aw.items') ?? '[]') as { name: string; productId?: string }[];
    const layouts = JSON.parse(localStorage.getItem('aw.layouts') ?? '[]') as { id: string }[];
    const active = JSON.parse(localStorage.getItem('aw.activeLayout') ?? 'null') as string | null;
    const id = active ?? layouts[0]?.id;
    if (!id || !name) return false;
    const item = items.find((i) => i.name === name);
    let p = products.find((x) => x.name === name)
      ?? (item?.productId ? products.find((x) => x.id === item.productId) : undefined)
      ?? products.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!p) {
      p = { id: item?.productId ?? `p-${name}`, name, clues: {} };
      products.push(p);
    }
    p.clues = { ...(p.clues ?? {}), [id]: clue };
    localStorage.setItem('aw.products', JSON.stringify(products));
    return true;
  }, { name, clue });
  if (!wrote) throw new Error(`could not seed a clue for ${name}`);
  await page.reload();
  await page.locator('.app').waitFor();
}

/** Saves an aisle answer on the item the Where sheet is asking about. */
export async function describeAisle(page: Page, aisle: string, opts: { side?: 'L' | 'R'; temp?: 'chilled' | 'frozen' | 'shelf'; pos?: 'front' | 'middle' | 'back' } = {}) {
  const clue: Record<string, unknown> = { kind: 'aisle', aisle };
  if (opts.side) clue.side = opts.side;
  if (opts.pos) clue.pos = opts.pos;
  if (opts.temp === 'chilled' || opts.temp === 'frozen') clue.temp = opts.temp;
  await seedClue(page, clue);
}

const DEPT_IDS: Record<string, string> = {
  produce: 'produce', floral: 'floral', bakery: 'bakery', deli: 'deli',
  meat: 'meat', seafood: 'seafood', dairy: 'dairy', frozen: 'frozen', pharmacy: 'pharmacy',
};

/** Saves a category answer on the item the Where sheet is asking about. */
export async function describeDept(page: Page, dept: string | RegExp) {
  const label = typeof dept === 'string' ? dept : dept.source;
  const id = DEPT_IDS[label.toLowerCase()] ?? label.toLowerCase();
  await seedClue(page, { kind: 'dept', dept: id });
}

/** Saves a wall answer on the item the Where sheet is asking about. */
export async function describeWall(page: Page, wall: 'Left' | 'Back' | 'Right' | 'Front', part?: string, temp?: 'chilled' | 'frozen') {
  const parts: Record<string, string> = {
    back: 'back', front: 'front', middle: 'middle', left: 'left', right: 'right',
    'left end': 'left', 'right end': 'right', 'left of the door': 'left', 'right of the door': 'right',
  };
  const clue: Record<string, unknown> = { kind: 'wall', wall: wall.toLowerCase() };
  if (part) clue.part = parts[part.toLowerCase()] ?? part.toLowerCase();
  if (temp) clue.temp = temp;
  await seedClue(page, clue);
}

/** A store built only from "Where was it?" answers: the example corner store (entrance front right). */
export function cornerStore() {
  const c = (name: string, categoryId: string | undefined, clue: object) => ({ id: name, name, ...(categoryId && { categoryId }), clues: { s1: clue } });
  const products = [
    c('Apples', 'produce_fruits', { kind: 'wall', wall: 'right', part: 'front' }),
    c('Bread', 'bakery_bread', { kind: 'wall', wall: 'right', part: 'back' }),
    c('Steak', 'meat_seafood', { kind: 'wall', wall: 'back', part: 'left' }),
    c('Juice', 'beverages_juice', { kind: 'wall', wall: 'back', part: 'right', temp: 'chilled' }),
    c('Hummus', undefined, { kind: 'wall', wall: 'left', part: 'back', temp: 'chilled' }),
    c('Pizza', 'frozen_pizza_appetizers', { kind: 'wall', wall: 'left', part: 'front', temp: 'frozen' }),
    c('Melon', 'produce_fruits', { kind: 'open', near: 'entrance', fixture: 'table' }),
    c('Ice cream', 'frozen_desserts_ice', { kind: 'open', near: 'middle', fixture: 'case', temp: 'frozen' }),
    c('Cereal', 'breakfast_cereal_sub', { kind: 'aisle', aisle: '5' }),
    c('Pasta', 'pasta_dry', { kind: 'aisle', aisle: '3', side: 'R' }),
  ];
  return {
    products,
    layouts: [{ id: 's1', name: 'Corner Market', width: 30, height: 24, places: [], entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 }, gen: { enabled: true, entrance: 'right', locked: [] } }],
    activeLayout: 's1',
    items: products.map((p, i) => ({ id: `i${i}`, name: p.name, productId: p.id, done: false })),
    display: { mapFull: true },
  };
}

/** Menu → Store → New store…: leaves the "Start the map" window open. */
export async function openNewStore(page: Page) {
  await menuSection(page, 'Store');
  await page.getByRole('button', { name: 'New store…' }).click();
}

/** Menu → Store → picks a store by name (the menu closes). */
export async function pickStore(page: Page, name: string | RegExp) {
  await menuSection(page, 'Store');
  await page.getByRole('radio', { name }).click();
  await closeMenu(page);
}

/** Closes the menu if it is open. */
export async function closeMenu(page: Page) {
  if (await page.getByRole('region', { name: 'Menu' }).isVisible()) await page.keyboard.press('Escape');
}

/** Menu → View: sets one checkbox (e.g. "Prices") and closes the menu. */
export async function setView(page: Page, label: string, on: boolean) {
  await menuSection(page, 'View');
  const box = page.getByRole('region', { name: 'Menu' }).getByLabel(label, { exact: true });
  if ((await box.isChecked()) !== on) await box.click();
  await closeMenu(page);
}

/** Menu → List → makes a list and makes it the active one (the menu closes). */
export async function createList(page: Page, name: string) {
  await menuSection(page, 'List');
  await page.getByLabel('New list name').fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await closeMenu(page);
}

/** Menu → List → makes the list whose name starts with `name` the active one (the menu closes). */
export async function selectList(page: Page, name: string) {
  await menuSection(page, 'List');
  await page.getByRole('region', { name: 'Menu' }).getByRole('radio', { name: new RegExp(`^${name}`) }).click();
  await closeMenu(page);
}

/** Menu → List → ticks "also shop" for another list on the Shop tab. */
export async function shopAlso(page: Page, name: string) {
  await menuSection(page, 'List');
  await page.getByRole('region', { name: 'Menu' }).getByLabel(new RegExp(`^${name}`)).check();
  await closeMenu(page);
}

/** Opens a menu section and presses one of its buttons (the menu closes unless it's a confirm step). */
export async function menuAction(page: Page, section: Parameters<typeof menuSection>[1], name: string | RegExp) {
  await menuSection(page, section);
  await page.getByRole('region', { name: 'Menu' }).getByRole('button', { name }).first().click();
}
