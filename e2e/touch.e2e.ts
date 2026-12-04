import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { addItems, fresh, saved } from './helpers';

/** Real touch input (the browser's own scroll handling included), not mouse events. */
async function touch(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y!, id: 1 }] });
  return {
    /** Presses, optionally holds still, drags along the points, then lets go. */
    async drag(from: { x: number; y: number }, to: { x: number; y: number }, holdMs = 0, steps = 12) {
      await send('touchStart', from.x, from.y);
      if (holdMs) await page.waitForTimeout(holdMs);
      for (let i = 1; i <= steps; i++) {
        await send('touchMove', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps);
        await page.waitForTimeout(16);
      }
      await send('touchEnd');
    },
  };
}

const centre = async (page: Page, sel: string, nth = 0) => {
  const b = (await page.locator(sel).nth(nth).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('holding a list row and dragging it to the map moves the item, not the page', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'Milk, Eggs, Bread, Apples, Rice, Beans, Pasta, Cheese, Butter, Yogurt, Onions, Carrots, Soup, Flour, Sugar');
  // Rice is the first row, on screen together with the map (no scrolling to get them both).
  const from = await centre(page, '.row:has-text("Rice") .name');
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y!, id: 1 }] });
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await send('touchStart', from.x, from.y);
  await page.waitForTimeout(700);
  // While the row is held the map comes up under the finger: aim at the Pasta & Rice aisle on it.
  await send('touchMove', from.x, from.y - 10);
  const map = await page.evaluate(() => {
    const top = [...document.querySelectorAll('svg.map')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    // The middle of the tallest, narrowest shelf (an aisle) on it.
    const shelf = [...top.querySelectorAll('.place')].map((el) => el.getBoundingClientRect()).filter((r) => r.height > r.width * 5)
      .sort((a, b) => b.height - a.height)[0];
    return { x: shelf.left + shelf.width / 2, y: shelf.top + shelf.height / 2 };
  });
  for (let i = 1; i <= 12; i++) {
    await send('touchMove', from.x + ((map.x - from.x) * i) / 12, from.y + ((map.y - from.y) * i) / 12);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThan(4);
  const rice = async () => (await saved<any[]>(page, 'products')).find((p) => p.name === 'Rice');
  await expect.poll(async () => Object.values((await rice())?.locations ?? {}).length).toBeGreaterThan(0);
});

test('moving a shelf with the Move tool on the Shop map drags the shelf, not the page', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'Milk, Eggs, Bread, Apples, Rice, Beans, Pasta, Cheese, Butter, Yogurt, Onions, Carrots, Soup, Flour, Sugar');
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y!, id: 1 }] });
  const floralId = (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Sample store').places.find((p: any) => /Floral/.test(p.label)).id;
  const placeAt = (_label: string) => page.evaluate((id) => {
    const r = document.querySelector(`svg.map [data-drop="${id}"]`)!.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, floralId);
  // A long press on the Floral area opens the map tools; Move arms it.
  const floral = await placeAt('Floral');
  await send('touchStart', floral.x, floral.y);
  await page.waitForTimeout(700);
  await send('touchEnd');
  await page.locator('.shop-tool-menu').getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.locator('.shop-map.touch-edit')).toBeVisible();
  const posOf = async () => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Sample store').places.find((p: any) => /Floral/.test(p.label));
  const before = await posOf();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  const start = await placeAt('Floral');
  await send('touchStart', start.x, start.y);
  for (let i = 1; i <= 10; i++) { await send('touchMove', start.x + i * 6, start.y - i * 3); await page.waitForTimeout(16); }
  await send('touchEnd');
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore)).toBeLessThan(4);
  await expect.poll(async () => { const a = await posOf(); return a.x !== before.x || a.y !== before.y; }).toBe(true);
});

test('dragging a row over other list rows does not land on the map, and dropping there changes nothing', async ({ page }) => {
  await fresh(page);
  await addItems(page, 'Milk, Eggs, Bread, Apples, Rice, Beans, Pasta, Cheese');
  const from = await centre(page, '.row:has-text("Rice") .name');
  const over = await centre(page, '.row:has-text("Beans") .name');
  const spotOf = async () => Object.values((await saved<any[]>(page, 'products')).find((p) => p.name === 'Rice')?.locations ?? {});
  const before = await spotOf();
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x!, y: y! , id: 1 }] });
  await send('touchStart', from.x, from.y);
  await page.waitForTimeout(700);
  await send('touchMove', from.x, from.y - 10);
  for (let i = 1; i <= 6; i++) {
    await send('touchMove', from.x + ((over.x - from.x) * i) / 6, from.y + ((over.y - from.y) * i) / 6);
    await page.waitForTimeout(16);
  }
  // Over the list: the drop bar names the item, not a shelf or "Open floor".
  await expect(page.locator('.drop-bar b')).toHaveText('Rice');
  await send('touchEnd');
  await page.waitForTimeout(300);
  expect(await spotOf()).toEqual(before);
});
