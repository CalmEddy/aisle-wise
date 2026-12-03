import { expect, test } from '@playwright/test';
import { addItems, fresh, noPageErrors, saved } from './helpers';

/** The kinds of things on the lists, to stock an empty store with. */
test('a new store with a list starts empty and stocks from the kinds on the lists', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await addItems(page, 'Milk');
  await addItems(page, 'Butter');
  await addItems(page, 'Apples');
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start the map' });
  await sheet.getByLabel('New store name').fill('Corner');
  // With a list, empty shelves are the default; the guessed aisles are one tap away.
  await expect(sheet.getByRole('radio', { name: /Empty shelves/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('button', { name: 'Create typical store' }).click();

  const corner = async () => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner');
  expect((await corner()).gen).toMatchObject({ blank: true, stockFirst: true });
  expect((await corner()).places.flatMap((p: any) => p.categories)).toEqual([]);

  // The door, then the picture of which way round; Stock shelves opens by itself.
  await page.locator('.map-ghost.tappable').nth(1).dispatchEvent('click');
  const which = page.getByRole('region', { name: 'Which way round is your store?' });
  await which.getByRole('button', { name: 'Aisle 1 and Produce on the left' }).click();
  const stock = page.getByRole('region', { name: 'Stock the shelves' });
  await expect(stock).toBeVisible();

  // Only what is on the lists, most first, with counts.
  const chips = stock.locator('[data-chip]');
  await expect(chips).toHaveCount(2);
  await expect(chips.nth(0)).toContainText('Dairy & Eggs');
  await expect(chips.nth(0)).toContainText('2');
  await expect(chips.nth(1)).toContainText('Produce');

  // Tap a chip, then a shelf: the existing way to stock it.
  await chips.nth(0).click();
  const wall = (await corner()).places.find((p: any) => p.id === 'g-wall-back-shelf');
  await page.evaluate((w) => {
    const svg = document.querySelector('svg.map') as SVGSVGElement;
    svg.scrollIntoView({ block: 'start' });
    const q = svg.createSVGPoint();
    q.x = w.x + w.length / 2;
    q.y = w.y + 0.5;
    const r = q.matrixTransform(svg.getScreenCTM()!);
    (window as any).__pt = { x: r.x, y: r.y };
  }, wall);
  const pt = await page.evaluate(() => (window as any).__pt);
  await page.mouse.click(pt.x, pt.y);
  await expect.poll(async () => (await corner()).places.find((p: any) => p.id === 'g-wall-back-shelf').categories).toEqual(['dairy_eggs']);

  // Once the shelves have been offered they are not opened again.
  expect((await corner()).gen.stockFirst).toBeUndefined();
  ok();
});

test('with no list, a blank store offers the six most common kinds', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start the map' });
  await expect(sheet.getByRole('radio', { name: /Typical aisles/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('radio', { name: /Empty shelves/ }).click();
  await sheet.getByLabel('New store name').fill('Corner');
  await sheet.getByRole('button', { name: 'Create typical store' }).click();
  await page.locator('.map-ghost.tappable').nth(1).dispatchEvent('click');
  await page.getByRole('region', { name: 'Which way round is your store?' }).getByRole('button', { name: 'Aisle 1 and Produce on the left' }).click();
  await expect(page.locator('[data-chip]')).toHaveCount(6);
});
