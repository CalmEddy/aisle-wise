import { expect, test } from '@playwright/test';
import { fresh, goTab } from './helpers';

const placeCount = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const layouts = JSON.parse(localStorage.getItem('aw.layouts')!) as { places: unknown[] }[];
    return layouts[0].places.length;
  });

test('Fix this part: tap a shelf on the Stores map, see what is here, delete it, and undo', async ({ page }) => {
  await fresh(page);
  await goTab(page, 'Stores');
  const before = await placeCount(page);
  await page.locator('svg.map .place').first().click();
  const card = page.getByRole('region', { name: /^Fix / });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: 'Turn it' })).toBeVisible();
  await expect(card.getByRole('group', { name: 'Move one square' })).toBeVisible();
  // What's here? opens the existing editor for what is stocked.
  await card.getByRole('button', { name: 'What’s here?' }).click();
  await expect(card.getByText(/What’s (on this shelf|in this area)/)).toBeVisible();
  // Chips, not a search box: tap a kind of thing to put it there.
  await expect(card.getByRole('group', { name: 'Departments' })).toBeVisible();
  await expect(card.getByRole('group', { name: 'Aisle goods' }).getByRole('button', { name: /Snacks/ })).toBeVisible();
  // Delete, with Undo.
  await card.getByRole('button', { name: 'Delete' }).click();
  await expect(card).toHaveCount(0);
  expect(await placeCount(page)).toBe(before - 1);
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await placeCount(page)).toBe(before);
});

test('Fix this part: Turn it and Move change the part, or say it is blocked', async ({ page }) => {
  await fresh(page);
  await goTab(page, 'Stores');
  await page.locator('svg.map .place').first().click();
  const card = page.getByRole('region', { name: /^Fix / });
  const state = () => page.evaluate(() => JSON.stringify((JSON.parse(localStorage.getItem('aw.layouts')!) as any[])[0].places.slice().sort((a: any, b: any) => a.id.localeCompare(b.id))));
  const before = await state();
  for (const dir of ['Move down', 'Move up', 'Move left', 'Move right']) await card.getByRole('button', { name: dir }).click();
  await card.getByRole('button', { name: 'Turn it' }).click();
  const moved = (await state()) !== before;
  const blocked = await card.getByText('Something is in the way there.').count();
  expect(moved || blocked > 0).toBe(true);
});
