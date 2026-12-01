import { expect, test, type Page } from '@playwright/test';
import { fresh, goTab, noPageErrors, saved } from './helpers';

const store = () => ({
  layouts: [{ id: 's1', name: 'Mine', width: 24, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 20, y: 15 },
    places: [
      { kind: 'shelf', id: 'sh1', label: 'Aisle 1', orientation: 'vertical', x: 5, y: 3, length: 8, categories: ['snacks'] },
      { kind: 'shelf', id: 'sh2', label: 'Aisle 2', orientation: 'vertical', x: 10, y: 3, length: 8, categories: ['snacks', 'pasta_rice_grains'] },
      { kind: 'shelf', id: 'sh3', label: 'Produce', orientation: 'vertical', x: 16, y: 3, length: 8, categories: ['produce'] },
    ] }],
  activeLayout: 's1',
  products: [
    { id: 'dog', name: 'Dog treats', categoryId: 'pet' },
    { id: 'chips', name: 'Corn chips', categoryId: 'snacks' },
  ],
});

const picker = (page: Page, name: string) => page.getByRole('dialog', { name });
const ghosts = (page: Page) => page.locator('.spot-picker svg.map .home-badge');
const loc = async (page: Page, name: string) => (await saved<any[]>(page, 'products')).find((p) => p.name === name)?.locations?.s1 as string | undefined;

test('Needs a place: a Where? button on the row opens the map, with the shelves for a kind numbered', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, store());
  await goTab(page, 'Items');
  await page.getByRole('button', { name: /^Needs a place/ }).click();
  const row = page.locator('.item-entry', { hasText: 'Dog treats' });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Where is Dog treats at Mine?' }).click();
  const dlg = picker(page, 'Where is Dog treats at Mine?');
  // Its own kind has no shelf yet, and says so.
  await expect(dlg).toContainText('No shelf stocks Pet Supplies yet');
  await expect(ghosts(page)).toHaveCount(0);
  // Another kind: its shelves are numbered on the map, in reading order.
  await dlg.getByRole('button', { name: 'Another kind…' }).click();
  await dlg.getByRole('group', { name: 'Aisle goods' }).getByRole('button', { name: /Snacks/ }).click();
  await expect(ghosts(page)).toHaveCount(2);
  await expect(ghosts(page).first().locator('text')).toHaveText('1');
  await expect(ghosts(page).nth(1).locator('text')).toHaveText('2');
  await expect(dlg).toContainText('Snacks & Candy');
  await ghosts(page).first().dispatchEvent('click');
  await dlg.getByRole('button', { name: 'Save this spot' }).click();
  expect(await loc(page, 'Dog treats')).toBe('sh1:snacks');
  // It leaves "Needs a place", and Undo brings the old state back.
  await expect(page.locator('.item-entry', { hasText: 'Dog treats' })).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect(await loc(page, 'Dog treats')).toBeUndefined();
  await expect(page.locator('.item-entry', { hasText: 'Dog treats' })).toBeVisible();
  ok();
});

test('the place picker numbers the shelves for the item’s own kind at once', async ({ page }) => {
  await fresh(page, store());
  await goTab(page, 'Items');
  await page.getByLabel('Search or add grocery items').fill('Corn chips');
  await page.locator('.item-entry .product-row', { hasText: 'Corn chips' }).click();
  await page.locator('.item-editor').getByRole('button', { name: 'Map', exact: true }).click();
  const dlg = picker(page, 'Where is Corn chips at Mine?');
  await expect(dlg).toContainText('Where Snacks & Candy goes: tap a number');
  await expect(ghosts(page)).toHaveCount(2);
  await expect(dlg.getByRole('button', { name: /Snacks/, pressed: true })).toBeVisible();
  // Tap the second number, then save.
  await ghosts(page).nth(1).dispatchEvent('click');
  await expect(dlg).toContainText('Aisle 2');
  await dlg.getByRole('button', { name: 'Save this spot' }).click();
  expect(await loc(page, 'Corn chips')).toBe('sh2:snacks');
});

test('the same picker on Shop (Change place on the map) numbers the item’s kind too', async ({ page }) => {
  await fresh(page, { ...store(), items: [{ id: 'i1', name: 'Corn chips', done: false, productId: 'chips' }] });
  await page.locator('main li', { hasText: 'Corn chips' }).getByRole('button', { name: /More options/ }).click();
  await page.getByRole('button', { name: 'Change place on the map' }).click();
  await expect(picker(page, 'Where is Corn chips?')).toContainText('Where Snacks & Candy goes');
  await expect(ghosts(page)).toHaveCount(2);
});
