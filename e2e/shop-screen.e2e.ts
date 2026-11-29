import { expect, test } from '@playwright/test';

async function start(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  await page.getByRole('button', { name: 'Add your first item' }).click();
}
async function add(page: import('@playwright/test').Page, names: string[]) {
  for (const n of names) { await page.keyboard.type(n); await page.keyboard.press('Enter'); await page.waitForTimeout(80); }
}

test('List / Map switch: List is the default, Map shows the whole store', async ({ page }) => {
  await start(page);
  await add(page, ['milk']);
  const view = page.getByRole('group', { name: 'View' });
  await expect(view.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  await view.getByRole('button', { name: 'Map' }).click();
  await expect(view.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-pressed', 'true');
  await view.getByRole('button', { name: 'List' }).click();
  await expect(page.locator('.map-wrap svg.map.strip')).toBeVisible();
});

test('a long list keeps an "Add an item" bar in reach until the add box is on screen', async ({ page }) => {
  await start(page);
  await add(page, 'milk,bread,eggs,apples,bananas,cereal,pasta,chips,soda,rice,beans,butter,cheese,chicken'.split(','));
  await page.evaluate(() => window.scrollTo(0, 0));
  const bar = page.getByRole('button', { name: 'Add an item' });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(page.getByLabel('Item to add')).toBeFocused();
  await expect(bar).toHaveCount(0);
});

test('an item already on the list offers "Add one more" and "Edit" in the search results', async ({ page }) => {
  await start(page);
  await add(page, ['milk']);
  await page.getByLabel('Item to add').fill('milk');
  await page.getByRole('button', { name: 'Add one more Milk' }).click();
  await expect(page.locator('main li', { hasText: 'Milk' }).locator('.qty-stepper, [aria-label*="quantity" i]').first()).toBeAttached();
  const qty = await page.evaluate(() => (JSON.parse(localStorage.getItem('aw.items')!) as any[]).find((i) => i.name === 'Milk').qty);
  expect(qty).toBe(2);
  await page.getByLabel('Item to add').fill('milk');
  await page.getByRole('button', { name: 'Edit Milk' }).click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
});

test('an item the map has no shelf for yet has a "Tap where it is" button', async ({ page }) => {
  await start(page);
  // A blank store: nothing is on the map, so the item falls back to the usual order.
  await page.getByRole('button', { name: /Sample store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'More layouts or blank…' }).click();
  await page.getByRole('radio', { name: /Blank/ }).click();
  await page.getByRole('button', { name: 'Create store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await add(page, ['cereal']);
  const place = page.getByRole('button', { name: 'Place Cereal on the map' });
  await expect(place.first()).toBeVisible();
  await place.first().click();
  await expect(page.getByRole('group', { name: /Where.s Cereal/ }).or(page.getByText(/Where was Cereal|Tap where/i)).first()).toBeVisible();
});
