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
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Map' }).click();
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
  await page.getByRole('button', { name: 'Hide the map' }).click();
  await tick(page, 'Milk');
  await expect(caption(page)).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(/Milk: saved at/i);
  await expect(page.locator('.toast').getByRole('button', { name: 'Change' })).toBeVisible();
});
