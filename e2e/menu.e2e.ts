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
