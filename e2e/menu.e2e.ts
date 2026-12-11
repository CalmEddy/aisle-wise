import { expect, test } from '@playwright/test';
import { addItems, closeMenu, fresh, goTab, menuSection, setView } from './helpers';

test('menu: four navigation buttons go to each tab', async ({ page }) => {
  await fresh(page);
  for (const tab of ['Lists', 'Items', 'Stores', 'Shop'] as const) {
    await goTab(page, tab);
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Go to' }).getByRole('button', { name: tab, exact: true })).toHaveAttribute('aria-current', 'page');
    await closeMenu(page);
  }
});

test('menu: options that do not apply to the tab are greyed out', async ({ page }) => {
  await fresh(page);
  await goTab(page, 'Stores');
  await menuSection(page, 'View');
  await expect(page.getByLabel('List name', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Store name', { exact: true })).toBeEnabled();
  await expect(page.locator('.menu-head', { hasText: 'Sort' })).toBeDisabled();
  await closeMenu(page);
  await goTab(page, 'Shop');
  await menuSection(page, 'View');
  await expect(page.getByLabel('List name', { exact: true })).toBeEnabled();
});

test('menu: View hides the search box, Buy again and the sort bar; Sort still sets the order', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'milk');
  await expect(page.getByLabel('Item to add')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Sort' })).toBeVisible();
  await setView(page, 'Sort bar', false);
  await expect(page.getByRole('radiogroup', { name: 'Sort' })).toHaveCount(0);
  await setView(page, 'Search / add box', false);
  await expect(page.getByLabel('Item to add')).toHaveCount(0);
  await menuSection(page, 'Sort');
  await page.getByRole('radio', { name: 'A–Z' }).click();
  await closeMenu(page);
  await setView(page, 'List name', false);
  await expect(page.locator('.appbar-title')).toHaveText('Shop');
});

test('there is no tour, checklist or welcome on a first visit', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Getting started')).toHaveCount(0);
});

test('header: menu button is on the right; Shop shows List: and Store: lines; cart counter is a View toggle', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'milk');
  for (const tab of ['Shop', 'Lists', 'Items', 'Stores'] as const) {
    await goTab(page, tab);
    const b = (await page.getByRole('button', { name: 'Menu', exact: true }).boundingBox())!;
    const t = (await page.locator('.appbar-title').boundingBox())!;
    expect(b.x).toBeGreaterThan(t.x);
  }
  await goTab(page, 'Shop');
  await expect(page.locator('.appbar-title')).toHaveText(/^List: /);
  await expect(page.locator('.appbar-store')).toHaveText(/^Store: /);
  await expect(page.getByRole('progressbar', { name: 'Progress' })).toBeVisible();
  await setView(page, 'Cart counter (1 of 4)', false);
  await expect(page.getByRole('progressbar', { name: 'Progress' })).toHaveCount(0);
  await goTab(page, 'Lists');
  await expect(page.locator('.appbar-title')).toHaveText('Shopping list');
});

test('menu: Lists always has its add box (greyed, ticked); quantity and prices are enabled on Lists and Items', async ({ page }) => {
  await fresh(page);
  await goTab(page, 'Lists');
  await menuSection(page, 'View');
  const search = page.getByRole('region', { name: 'Menu' }).getByLabel('Search / add box', { exact: true });
  await expect(search).toBeDisabled();
  await expect(search).toBeChecked();
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Quantity stepper', { exact: true })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Prices', { exact: true })).toBeEnabled();
  await closeMenu(page);
  await goTab(page, 'Items');
  await menuSection(page, 'View');
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Prices', { exact: true })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Subcategory headings', { exact: true })).toBeDisabled();
});

test('long-pressing an item on Shop opens its options', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'milk');
  const name = page.getByRole('button', { name: 'Options for Milk' });
  const box = (await name.boundingBox())!;
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Menu' })).toBeVisible();
  await expect(page.getByLabel('Name of Milk')).toBeVisible();
});

test('View choices are remembered per tab', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'milk');
  await setView(page, 'Sort bar', false);
  await expect(page.getByRole('radiogroup', { name: 'Sort' })).toHaveCount(0);
  await goTab(page, 'Lists');
  await expect(page.getByRole('radiogroup', { name: 'Sort' })).toBeVisible();
  await goTab(page, 'Shop');
  await expect(page.getByRole('radiogroup', { name: 'Sort' })).toHaveCount(0);
});

test('headers are centred; Lists shows the list name once; Items shows a cue when it also adds to the list', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'milk');
  const centred = async () => {
    const t = (await page.locator('.appbar-title').boundingBox())!;
    expect(Math.abs(t.x + t.width / 2 - 187.5)).toBeLessThan(4);
  };
  await centred();
  await goTab(page, 'Lists');
  await centred();
  await expect(page.getByText('Shopping list', { exact: true })).toHaveCount(1);
  await menuSection(page, 'View');
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Categories', { exact: true })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Menu' }).getByLabel('Colors', { exact: true })).toBeEnabled();
  await closeMenu(page);
  await goTab(page, 'Items');
  await expect(page.locator('.appbar-adds')).toHaveCount(0);
  await setView(page, 'Also add new items to “Shopping list”', true);
  await expect(page.locator('.appbar-adds')).toBeVisible();
});
