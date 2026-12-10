import { expect, test } from '@playwright/test';
import { enterBuildMode, fresh, goTab } from './helpers';

test('the menu greys list and sort on the store editor', async ({ page }) => {
  await fresh(page);
  await enterBuildMode(page);
  await page.getByRole('button', { name: 'Edit map menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu.getByRole('button', { name: 'List Not on this screen' })).toBeDisabled();
  await expect(menu.getByRole('button', { name: 'Sort Not on this screen' })).toBeDisabled();
  await expect(menu.getByRole('checkbox', { name: 'Show list name' })).toHaveCount(0);
  // Store still opens, and Edit map is the current tool.
  await menu.getByRole('button', { name: /Store/ }).click();
  await expect(menu.getByRole('button', { name: 'Editing the map' })).toBeVisible();
});

test('show list name is grey on Stores and applies on Shop', async ({ page }) => {
  await fresh(page);
  await goTab(page, 'Stores');
  await page.getByRole('button', { name: 'Stores menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await menu.getByRole('button', { name: /View/ }).click();
  const listName = menu.getByRole('checkbox', { name: 'Show list name' });
  await expect(listName).toBeDisabled();
  await goTab(page, 'Shop');
  await page.getByRole('button', { name: 'Shop menu' }).click();
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: /View/ }).click();
  const show = page.getByRole('checkbox', { name: 'Show list name' });
  await expect(show).toBeChecked();
  await show.uncheck();
  await expect(page.getByRole('button', { name: /List:/ })).toHaveCount(0);
  await show.check();
  await expect(page.getByRole('button', { name: /List:/ })).toBeVisible();
});
