import { expect, test, type Page } from '@playwright/test';
import { fresh, goTab, noPageErrors, saved, menuSection } from './helpers';

const data = {
  products: [
    { id: 'p-zorp', name: 'Zorp' },
    { id: 'p-blarg', name: 'Blarg' },
    { id: 'p-chips', name: 'Corn chips', categoryId: 'snacks_chips' },
  ],
};
const cat = async (page: Page, id: string) => (await saved<any[]>(page, 'products')).find((p) => p.id === id)?.categoryId;

async function menu(page: Page) {
  await menuSection(page, 'Item tools');
}

test('Sort: one item at a time, tap a category, next appears; Skip and Undo work', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await page.getByRole('group', { name: 'Show' }).getByRole('button', { name: /^No category/ }).click();
  const card = page.getByRole('region', { name: 'Sort items into categories' });
  await expect(card).toContainText('2 left');
  await expect(card.locator('.sort-name')).toHaveText('Blarg');
  // Most-used categories are the chips.
  await card.getByRole('group', { name: 'Pick a category' }).getByRole('button', { name: /Chips/ }).click();
  expect(await cat(page, 'p-blarg')).toBe('snacks_chips');
  await expect(card).toContainText('1 left');
  await expect(card.locator('.sort-name')).toHaveText('Zorp');
  await card.getByRole('button', { name: 'Skip' }).click();
  await expect(card).toContainText('You skipped the rest');
  await card.getByRole('button', { name: 'Show them again' }).click();
  await expect(card.locator('.sort-name')).toHaveText('Zorp');
  // "+ New" makes a category and files the item in it, with one Undo.
  await card.getByRole('button', { name: 'New', exact: true }).click();
  await card.getByLabel('New category name').fill('Camping');
  await card.getByRole('button', { name: 'Add & choose' }).click();
  const camping = (await saved<any[]>(page, 'categories')).find((c) => c.name === 'Camping');
  expect(camping).toBeTruthy();
  expect(await cat(page, 'p-zorp')).toBe(camping.id);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect(await cat(page, 'p-zorp')).toBeUndefined();
  expect((await saved<any[]>(page, 'categories')).some((c) => c.name === 'Camping')).toBe(false);
  ok();
});

test('a row without a category has a "+ Category" chip that opens the chips in place', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await page.getByLabel('Search or add grocery items').fill('Zorp');
  await page.getByRole('button', { name: 'Pick a category for Zorp' }).click();
  await expect(page.locator('.item-editor')).toHaveCount(0);
  await page.getByRole('group', { name: 'Category for Zorp' }).getByRole('button', { name: /Chips/ }).click();
  expect(await cat(page, 'p-zorp')).toBe('snacks_chips');
  await expect(page.getByRole('button', { name: 'Pick a category for Zorp' })).toHaveCount(0);
  ok();
});

test('adding an item with no guess puts its category chips right there', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await page.getByLabel('Search or add grocery items').fill('Qwzxv');
  await page.getByLabel('Search or add grocery items').press('Enter');
  const pick = page.getByRole('group', { name: 'Category for Qwzxv' });
  await expect(pick).toBeVisible();
  await pick.getByRole('button', { name: /Chips/ }).click();
  const p = (await saved<any[]>(page, 'products')).find((x) => x.name === 'Qwzxv');
  expect(p.categoryId).toBe('snacks_chips');
  ok();
});

test('"+" on a group heading adds subcategories one after another', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await page.getByRole('button', { name: /^Add a subcategory to/ }).first().click();
  const box = page.getByLabel(/^New subcategory in/);
  await box.fill('Dips');
  await box.press('Enter');
  await box.fill('Salsa');
  await box.press('Enter');
  const cats = await saved<any[]>(page, 'categories');
  const dips = cats.find((c) => c.name === 'Dips');
  const salsa = cats.find((c) => c.name === 'Salsa');
  expect(dips.parent).toBeTruthy();
  expect(salsa.parent).toBe(dips.parent);
  await expect(box).toBeFocused();
  ok();
});

test('select several, then one window with chips and a search box files them all', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await menu(page);
  await page.getByRole('button', { name: /Select items|Stop selecting/ }).click();
  await page.getByRole('button', { name: 'Show all items' }).click();
  await page.getByLabel('Select Zorp').check();
  await page.getByLabel('Select Blarg').check();
  await page.getByRole('button', { name: 'Category…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Category for 2 items' });
  await expect(dlg.getByRole('button', { name: 'Search' })).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'More…' })).toHaveCount(0);
  await dlg.getByRole('combobox', { name: 'Find a category' }).fill('Potatoes');
  await dlg.getByRole('option').filter({ hasText: 'Potatoes, Onions' }).first().click();
  expect(await cat(page, 'p-zorp')).toBe('produce_potatoes_onions');
  expect(await cat(page, 'p-blarg')).toBe('produce_potatoes_onions');
  ok();
});

test('filters end with Not Placed; no select hint', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  const chips = page.getByRole('group', { name: 'Show' }).getByRole('button');
  const texts = (await chips.allTextContents()).map((t) => t.replace(/\s*\d+$/, '').trim());
  expect(texts[0]).toBe('All');
  expect(texts[1]).toBe('No category');
  expect(texts[texts.length - 1]).toBe('Not Placed');
  await menu(page);
  await page.getByRole('button', { name: /Select items|Stop selecting/ }).click();
  await expect(page.getByText('Tap items to select.')).toHaveCount(0);
  ok();
});

test('long-press a row to start selecting', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await page.getByLabel('Search or add grocery items').fill('Zorp');
  const rowBtn = page.locator('.product-row', { hasText: 'Zorp' });
  const b = (await rowBtn.boundingBox())!;
  await page.mouse.move(b.x + 20, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByRole('toolbar', { name: 'Selected items' })).toContainText('1 selected');
  ok();
});

test('Manage categories opens full screen, takes a pasted list, and ✓ Done closes it', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, data);
  await goTab(page, 'Items');
  await expect(page.getByRole('tab', { name: 'Categories' })).toHaveCount(0);
  await menu(page);
  await page.getByRole('button', { name: 'Manage categories' }).click();
  const screen = page.getByRole('region', { name: 'Manage categories' });
  await expect(screen).toBeVisible();
  await screen.getByText('Paste a list').click();
  await screen.getByLabel('Categories to paste').fill('Garden\n  Seeds\n  Tools\nCamping');
  await screen.getByRole('button', { name: 'Add these' }).click();
  await expect(screen).toContainText('Added 4 categories');
  const cats = await saved<any[]>(page, 'categories');
  const garden = cats.find((c) => c.name === 'Garden');
  expect(cats.filter((c) => c.parent === garden.id).map((c) => c.name)).toEqual(['Seeds', 'Tools']);
  expect(cats.find((c) => c.name === 'Camping').parent).toBeUndefined();
  await screen.getByRole('button', { name: 'Done' }).click();
  await expect(screen).toHaveCount(0);
  ok();
});
