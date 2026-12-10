import { expect, test } from '@playwright/test';
import { emptyMap, setView, goTab, openNewStore } from './helpers';

async function start(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  await page.getByRole('button', { name: 'Add your first item' }).click();
}
async function add(page: import('@playwright/test').Page, names: string[]) {
  for (const n of names) { await page.keyboard.type(n); await page.keyboard.press('Enter'); await page.waitForTimeout(80); }
}

test('Map switch: the whole map is on by default, and the switch hides and shows it', async ({ page }) => {
  await start(page);
  await add(page, ['milk']);
  await expect(page.locator('.map-wrap svg.map')).toBeVisible();
  await expect(page.locator('.map-wrap svg.map.strip')).toHaveCount(0);
  await setView(page, 'Map', false);
  await expect(page.locator('.map-wrap svg.map')).toHaveCount(0);
  await setView(page, 'Map', true);
  await expect(page.locator('.map-wrap svg.map')).toBeVisible();
  await expect(page.locator('.map-wrap svg.map')).toBeVisible();
});

test('a long list keeps an "Add an item" bar in reach until the add box is on screen', async ({ page }) => {
  await start(page);
  await add(page, 'milk,bread,eggs,apples,bananas,cereal,pasta,chips,soda,rice,beans,butter,cheese,chicken'.split(','));
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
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
  await expect(page.getByRole('group', { name: /Options for Milk/ })).toBeVisible();
});

test('an item the map has no shelf for yet is under "Not Located Yet at Corner", with no Tap-where-it-is button', async ({ page }) => {
  await start(page);
  await openNewStore(page);
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  await emptyMap(page, 'Corner');
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await add(page, ['cereal']);
  await expect(page.locator('.by-clue').getByRole('heading', { name: 'Not Located Yet at Corner' })).toBeVisible();
  await expect(page.getByText('Tap where it is')).toHaveCount(0);
});

test('on Shop the add box sits right under the header and suggestions drop down below it', async ({ page }) => {
  await start(page);
  await add(page, 'bread,eggs,apples,bananas,cereal,pasta,chips,soda,rice,beans'.split(','));
  await page.evaluate(() => window.scrollTo(0, 0));
  const input = page.getByLabel('Item to add');
  const head = (await page.locator('.appbar').boundingBox())!;
  const box = (await input.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(head.y + head.height);
  expect(box.y - (head.y + head.height)).toBeLessThan(80);
  await input.fill('mil');
  const popup = page.locator('.suggestions').first();
  await expect(popup).toBeVisible();
  const p = (await popup.boundingBox())!;
  expect(p.y).toBeGreaterThanOrEqual(box.y + box.height - 2);
  await expect(page.locator('.suggestions .suggestion').first()).toContainText('Milk');
  await page.locator('.suggestions .suggestion').first().getByRole('button', { name: 'Add to list' }).click();
  await expect(page.locator('.suggestions')).toHaveCount(0);
});

test('the header keeps the list name whole beside the menu button, with the counter beside it', async ({ page }) => {
  for (const width of [360, 375, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await start(page);
    await add(page, ['milk', 'bread']);
    await page.evaluate(() => window.scrollTo(0, 0));
    const name = page.locator('.appbar-title');
    await expect(name).toHaveText('List: Shopping list');
    await expect(page.locator('.appbar-store')).toContainText('Store: ');
    expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth), `list name clipped at ${width}px`).toBe(true);
    // The counter is at the left, level with the title.
    const prog = (await page.getByRole('progressbar', { name: 'Progress' }).boundingBox())!;
    const title = (await name.boundingBox())!;
    expect(prog.x + prog.width).toBeLessThanOrEqual(title.x + 2);
    // The menu button fits on screen.
    const b = (await page.getByRole('button', { name: 'Menu', exact: true }).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(width);
  }
});
