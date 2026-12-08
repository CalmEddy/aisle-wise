import { expect, test, type Page } from '@playwright/test';
import { addItems, fresh, saved, tapMap, tick } from './helpers';

/** A new typical store (its dairy is a clear guess), with Milk on the list, ready to tick. */
async function cornerStoreWithMilk(page: Page) {
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await addItems(page, 'Milk');
  // A typical store learns from check-off and does not ask where things are.
  // These tests cover the placement cue, which returns when that updating is off.
  await page.evaluate(() => {
    const layouts = JSON.parse(localStorage.getItem('aw.layouts') ?? '[]') as { name: string; gen?: { enabled?: boolean } }[];
    localStorage.setItem('aw.layouts', JSON.stringify(layouts.map((l) =>
      l.name === 'Corner' && l.gen ? { ...l, gen: { ...l.gen, enabled: false } } : l)));
  });
  await page.reload();
}

const caption = (page: Page) => page.locator('.cue-caption');
const productOf = async (page: Page, name: string) => (await saved<any[]>(page, 'products')).find((p) => p.name === name);
const cornerId = async (page: Page) => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner').id as string;

test('a first-time placement shows on the map: a marker, an outlined shelf, and a small message', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await tick(page, 'Milk');
  await expect(caption(page)).toContainText(/Milk placed at .+\. Tap the dot to keep it, or another shelf to move it\./);
  await expect(page.locator('svg.map .cue-marker')).toBeVisible();
  // The shelf is outlined, and no box with Change / Undo text buttons appears.
  await expect(page.locator('svg.map .place.changed')).not.toHaveCount(0);
  await expect(page.locator('.toast')).toHaveCount(0);
  // The message and buttons are for everyone: keep, change another way, undo.
  for (const name of ['Keep Milk at', 'Change where Milk is', 'Undo placing Milk']) {
    await expect(caption(page).getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }
});

test('tapping the marker keeps it: it settles, says so, and fades; nothing more is saved', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await tick(page, 'Milk');
  const id = await cornerId(page);
  const before = await productOf(page, 'Milk');
  // The marker has no taps of its own: the map decides, and a tap on the marker's spot keeps it.
  const box = (await page.locator('svg.map .cue-marker .cue-disc').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(caption(page)).toContainText('Kept Milk at');
  await expect(page.locator('svg.map .cue-marker.kept')).toBeVisible();
  await expect(caption(page)).toHaveCount(0, { timeout: 4000 });
  const after = await productOf(page, 'Milk');
  expect(after.locations?.[id]).toEqual(before.locations?.[id]);
  expect(after.clues?.[id]).toEqual(before.clues?.[id]);
});

test('ignored, the marker stays until the next item is picked up', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await addItems(page, 'Bread');
  await tick(page, 'Milk');
  await expect(caption(page)).toBeVisible();
  // Well past the old few seconds, it's still there.
  await page.waitForTimeout(7000);
  await expect(caption(page)).toBeVisible();
  await expect(page.locator('svg.map .cue-marker')).toBeVisible();
  // Picking up the next item ends it (or replaces it with that item's own).
  await tick(page, 'Bread');
  await expect(caption(page)).not.toContainText('Milk');
  // The place stays saved.
  const id = await cornerId(page);
  const milk = await productOf(page, 'Milk');
  expect(milk.locations?.[id] ?? milk.clues?.[id]).toBeTruthy();
});

test('the undo icon takes the place back', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await tick(page, 'Milk');
  const id = await cornerId(page);
  await caption(page).getByRole('button', { name: 'Undo placing Milk' }).click();
  await expect(caption(page)).toHaveCount(0);
  const milk = await productOf(page, 'Milk');
  expect(milk.locations?.[id]).toBeUndefined();
  expect(milk.clues?.[id]).toBeUndefined();
});

test('tapping another shelf moves the item there', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await tick(page, 'Milk');
  await expect(caption(page)).toBeVisible();
  const layout = (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner');
  const bakery = layout.places.find((p: any) => p.id === 'g-dept-bakery');
  const at = bakery.kind === 'area'
    ? [bakery.x + bakery.w / 2, bakery.y + bakery.h / 2]
    : bakery.orientation === 'vertical' ? [bakery.x + 0.5, bakery.y + bakery.length / 2] : [bakery.x + bakery.length / 2, bakery.y + 0.5];
  await tapMap(page, at[0], at[1]);
  await expect(caption(page)).toContainText(/Moved Milk to/);
  const milk = await productOf(page, 'Milk');
  expect(String(milk.locations?.[layout.id])).toMatch(/^g-dept-bakery/);
});

test('with the map hidden, the old one-line message is used instead (nothing is lost)', async ({ page }) => {
  await cornerStoreWithMilk(page);
  await page.getByRole('switch', { name: 'Map' }).click();
  await tick(page, 'Milk');
  await expect(caption(page)).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(/Milk: saved at/i);
  await expect(page.locator('.toast').getByRole('button', { name: 'Change' })).toBeVisible();
});

// ---- Put in the cart where you're standing ----
// (You can stand in an open area, not on a shelf, so these stores have two areas.)

const twoAreas = () => ({
  layouts: [{ id: 's1', name: 'Mine', width: 20, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 17, y: 15 },
    places: [
      { kind: 'area', id: 'ar1', label: 'Area 1', x: 3, y: 3, w: 5, h: 5, categories: [] },
      { kind: 'area', id: 'ar2', label: 'Area 2', x: 12, y: 3, w: 5, h: 5, categories: [] },
    ] }],
  activeLayout: 's1',
  display: { noAskStores: ['s1'] },
});

/** Stand in an area (tap it on the whole map), then put a thing straight in the cart with Got it. */
async function gotItAt(page: Page, gx: number, gy: number, name: string, opts: { hideMap?: boolean } = {}) {
  // (Something is already on the list, so the View switch is there.)
  await tapMap(page, gx, gy);
  if (opts.hideMap) await page.getByRole('switch', { name: 'Map' }).click();
  await page.getByLabel('Item to add').fill(name);
  await page.locator('.suggestions .suggestion', { hasText: name }).first().locator('.s-btn.cart').click();
}
const where = async (page: Page, name: string) => String((await saved<any[]>(page, 'products')).find((p) => p.name === name).locations.s1);

test('put straight in the cart where you are standing: the map shows where it was saved, not a box', async ({ page }) => {
  await fresh(page, twoAreas());
  await addItems(page, 'Bread');
  await gotItAt(page, 5.5, 5.5, 'Oatmeal');
  await expect(caption(page)).toContainText(/Oatmeal placed at Area 1/);
  await expect(page.locator('svg.map .cue-marker')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  expect(await where(page, 'Oatmeal')).toMatch(/^ar1@/);
  // The undo icon takes the add back.
  await caption(page).getByRole('button', { name: 'Undo placing Oatmeal' }).click();
  expect((await saved<any[]>(page, 'items')).some((i) => i.name === 'Oatmeal')).toBe(false);
});

// ---- In the cart away from where it's saved ----

const milkSavedInArea1 = () => ({ ...twoAreas(), products: [{ id: 'milk', name: 'Milk', categoryId: 'dairy_eggs', locations: { s1: 'ar1@0.5,0.5' } }] });
const question = (page: Page) => page.getByRole('alertdialog', { name: 'Is Milk here?' });

test('in the cart away from where it is saved: both places are marked, and tapping one answers', async ({ page }) => {
  await fresh(page, milkSavedInArea1());
  await addItems(page, 'Bread');
  await gotItAt(page, 14.5, 5.5, 'Milk');
  await expect(question(page)).toContainText(/Milk is in your cart, but it’s saved at Area 1.*\. Is it here at Area 2.*\?/);
  await expect(page.locator('svg.map .cue-marker.old')).toBeVisible();
  await expect(page.locator('svg.map .cue-marker:not(.old)')).toBeVisible();
  await expect(page.locator('.toast')).toHaveCount(0);
  // It stays compact, so the map above it is still there to tap (under half the map).
  const qBox = (await question(page).boundingBox())!;
  const mapBox = (await page.locator('svg.map').first().boundingBox())!;
  expect(qBox.height).toBeLessThan(mapBox.height * 0.5);
  // Tapping the marker where you are (in Area 2) says it's here.
  await tapMap(page, 14.5, 5.5);
  await expect(question(page)).toHaveCount(0);
  expect(await where(page, 'Milk')).toMatch(/^ar2@/);
});

test('in the cart away from where it is saved: Keep, or tapping the saved place, leaves it where it was', async ({ page }) => {
  await fresh(page, milkSavedInArea1());
  await addItems(page, 'Bread');
  await gotItAt(page, 14.5, 5.5, 'Milk');
  await question(page).getByRole('button', { name: /^Keep Area 1/ }).click();
  await expect(question(page)).toHaveCount(0);
  expect(await where(page, 'Milk')).toMatch(/^ar1@/);
  // Again, this time answered on the map: a tap on the saved place's marker (Area 1).
  await page.getByLabel('Item to add').fill('Milk');
  await page.locator('.suggestions .suggestion', { hasText: 'Milk' }).first().locator('.s-btn.cart').click();
  await expect(question(page)).toBeVisible();
  await tapMap(page, 5.5, 5.5);
  await expect(question(page)).toHaveCount(0);
  expect(await where(page, 'Milk')).toMatch(/^ar1@/);
});

test('the "It’s here" button moves it', async ({ page }) => {
  await fresh(page, milkSavedInArea1());
  await addItems(page, 'Bread');
  await gotItAt(page, 14.5, 5.5, 'Milk');
  await question(page).getByRole('button', { name: 'It’s here' }).click();
  expect(await where(page, 'Milk')).toMatch(/^ar2@/);
});

test('with the map hidden, the cart question is the old message (Move here / Keep) and still works', async ({ page }) => {
  await fresh(page, milkSavedInArea1());
  await addItems(page, 'Bread');
  await gotItAt(page, 14.5, 5.5, 'Milk', { hideMap: true });
  await expect(caption(page)).toHaveCount(0);
  const q = page.getByRole('alertdialog', { name: 'Move Milk?' });
  await expect(q).toContainText(/saved at Area 1/);
  await q.getByRole('button', { name: 'Move here' }).click();
  expect(await where(page, 'Milk')).toMatch(/^ar2@/);
});
