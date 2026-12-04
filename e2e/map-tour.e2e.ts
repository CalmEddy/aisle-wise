import { expect, test } from '@playwright/test';
import { addItems, fresh, noPageErrors, saved } from './helpers';

test('a new empty store teaches stocking from the map on the Shop tab, and the tour can be skipped', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await addItems(page, 'Milk');
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start the map' });
  await sheet.getByLabel('New store name').fill('Corner');
  await sheet.getByRole('button', { name: 'Create typical store' }).click();
  await page.locator('.map-ghost.tappable').nth(1).dispatchEvent('click');
  await page.getByRole('region', { name: 'Which way round is your store?' }).getByRole('button', { name: 'Aisle 1 and Produce on the left' }).click();

  // There is no Stock shelves button; the tour is on the Shop tab.
  await expect(page.getByRole('button', { name: 'Stock shelves' })).toHaveCount(0);
  const tour = page.getByRole('region', { name: 'Map tour' });
  await expect(tour).toContainText('1 of 5');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Say what a shelf holds');
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour).toContainText('1 of 5');
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'Next' }).click();
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);
  const l = (await saved<any[]>(page, 'layouts')).find((x) => x.name === 'Corner');
  expect(l.gen.stockFirst).toBeFalsy();
  ok();
});
