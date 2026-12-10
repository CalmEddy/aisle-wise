import { expect, test } from '@playwright/test';
import { goTab } from './helpers';

test('first visit: a short welcome with two ways in; not shown again', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  const intro = page.getByRole('dialog', { name: 'How Aisle Wise works' });
  await expect(intro.getByRole('button', { name: 'Make a shopping list' })).toBeVisible();
  await expect(intro.getByRole('button', { name: 'I’m shopping now' })).toBeVisible();
  await expect(intro.getByRole('button', { name: 'Practice with the sample store' })).toBeVisible();
  await intro.getByRole('button', { name: 'I’m shopping now' }).click();
  await expect(page.locator('.store-sheet')).toBeVisible();
  await page.locator('.store-sheet').getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  await expect(intro).toHaveCount(0);
  // Help (?) is at the top of Shop and restarts the tour.
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: 'Tour: shopping' }).click();
  await expect(page.getByRole('region', { name: 'Getting started', exact: true })).toContainText('Add three things you need');
});

test('people who already use the app don’t get the intro', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.items', JSON.stringify([{ id: 'a', name: 'Milk', done: false }])); });
  await page.reload();
  await expect(page.locator('main .name').first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'How Aisle Wise works' })).toHaveCount(0);
});

test('the menu reaches every screen, and the bar stays at the bottom', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  const bar = page.getByRole('button', { name: 'Shop menu' });
  await expect(bar).toBeVisible();
  const box = (await bar.boundingBox())!;
  const vh = page.viewportSize()!.height;
  expect(Math.round(box.y + box.height)).toBe(vh);
  expect(box.height).toBeGreaterThanOrEqual(56);
  await bar.click();
  const tabs = page.getByRole('tablist', { name: 'Go to' });
  await expect(tabs.getByRole('tab')).toHaveText(['Lists', 'Shop', 'Items', 'Stores']);
  await expect(tabs.getByRole('tab', { name: 'Shop' })).toHaveAttribute('aria-selected', 'true');
  for (const name of ['Lists', 'Items', 'Stores', 'Shop']) {
    await page.getByRole('tab', { name }).click();
    await expect(page.getByRole('button', { name: `${name} menu` })).toBeVisible();
    await page.getByRole('button', { name: `${name} menu` }).click();
  }
  await expect(page.getByRole('tab', { name: 'Setup' })).toHaveCount(0);
});

test('Lists and Items have no store or More controls; Share sits with the list and the store', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  for (const name of ['Lists', 'Items'] as const) {
    await goTab(page, name);
    await expect(page.locator('header.top')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Store:/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More', exact: true })).toHaveCount(0);
  }
  // Lists: Share opens the sheet with the list ticked and the map not.
  await goTab(page, 'Lists');
  await page.getByRole('button', { name: /^More for / }).click();
  await page.getByRole('menuitem', { name: 'Share', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Share' });
  // With live sharing set up, a one-time copy is tucked behind a link; otherwise it's shown straight away.
  const copyLink = sheet.getByRole('button', { name: /Send a copy instead/ });
  if (await copyLink.count()) await copyLink.click();
  await expect(sheet.getByRole('checkbox', { name: /Shopping list/ })).toBeChecked();
  await expect(sheet.getByRole('checkbox', { name: /store’s map/ })).not.toBeChecked();
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  // Stores: store name stays, the store card's Share opens it with the map ticked.
  await goTab(page, 'Stores');
  const done = page.getByRole('button', { name: 'Done', exact: true });
  if (await done.count()) await done.click();
  await expect(page.getByRole('button', { name: /^Store:/ })).toBeVisible();
  await page.getByRole('region', { name: 'Store details' }).getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Share' }).getByRole('checkbox', { name: /store’s map/ })).toBeChecked();
});
