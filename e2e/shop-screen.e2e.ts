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

test('on Shop, suggestions pop up above the add box and stay on screen; on Lists they stay below it', async ({ page }) => {
  await start(page);
  await add(page, 'bread,eggs,apples,bananas,cereal,pasta,chips,soda,rice,beans'.split(','));
  const input = page.getByLabel('Item to add');
  await input.scrollIntoViewIfNeeded();
  await input.fill('mil');
  const popup = page.locator('.suggestions.above');
  await expect(popup).toBeVisible();
  const p = (await popup.boundingBox())!;
  const i = (await input.boundingBox())!;
  expect(p.y + p.height).toBeLessThanOrEqual(i.y);
  expect(p.y).toBeGreaterThanOrEqual(0);
  // Nearest match is next to the box (the bottom of the pop-up), the "new item" row is farthest.
  const rows = page.locator('.suggestions.above .suggestion');
  const first = (await rows.first().boundingBox())!;
  const last = (await rows.last().boundingBox())!;
  expect(first.y).toBeGreaterThan(last.y);
  await expect(rows.first()).toContainText('Milk');
  // A short screen (the keyboard open) still shows the pop-up inside it.
  await page.setViewportSize({ width: 375, height: 430 });
  await input.scrollIntoViewIfNeeded();
  const q = (await popup.boundingBox())!;
  expect(q.y).toBeGreaterThanOrEqual(0);
  // Pick one: it goes on the list and the pop-up closes.
  await rows.first().getByRole('button', { name: 'Add to list' }).click();
  await expect(popup).toHaveCount(0);

  // On the Lists tab the box is near the top, so suggestions stay below it.
  await page.setViewportSize({ width: 375, height: 760 });
  await page.getByRole('tab', { name: 'Lists' }).click();
  await page.getByLabel('Item to add').fill('oat');
  await expect(page.locator('.suggestions.above')).toHaveCount(0);
  const below = (await page.locator('.suggestions').first().boundingBox())!;
  const box = (await page.getByLabel('Item to add').boundingBox())!;
  expect(below.y).toBeGreaterThan(box.y);
});

test('the header keeps the list name whole beside the options and help buttons, with progress on the store line', async ({ page }) => {
  for (const width of [360, 375, 390]) {
    await page.setViewportSize({ width, height: 700 });
    await start(page);
    await add(page, ['milk', 'bread']);
    await page.evaluate(() => window.scrollTo(0, 0));
    const name = page.locator('.list-pick-hero-name');
    await expect(name).toHaveText('Shopping list');
    expect(await name.evaluate((e) => e.scrollWidth <= e.clientWidth), `list name clipped at ${width}px`).toBe(true);
    // Progress is on the store line, under the title row.
    const prog = (await page.getByRole('progressbar', { name: 'Progress' }).boundingBox())!;
    const title = (await name.boundingBox())!;
    expect(prog.y).toBeGreaterThan(title.y + title.height - 4);
    // The three controls fit on one row.
    for (const label of ['List options', 'Help']) {
      const b = (await page.getByRole('button', { name: label, exact: true }).first().boundingBox())!;
      expect(b.x + b.width).toBeLessThanOrEqual(width);
    }
  }
});

test('the swipe hint slides the row far enough to show the whole "Got it" label', async ({ page }) => {
  await start(page);
  await page.evaluate(() => localStorage.removeItem('aw.swipeHintSeen'));
  await page.reload();
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await add(page, ['milk']);
  // The nudge peaks about a second in (a delay, then 40% of its length).
  await page.waitForFunction(() => {
    const el = document.querySelector('.swipe-top.swipe-hint');
    return !!el && new DOMMatrix(getComputedStyle(el).transform).m41 >= 90;
  }, null, { timeout: 5000 });
  const label = await page.evaluate(() => {
    const el = document.querySelector('.swipe-right')!;
    const r = document.createRange();
    r.selectNodeContents(el);
    const pad = parseFloat(getComputedStyle(el).paddingLeft);
    return { needs: pad + r.getBoundingClientRect().width, shift: new DOMMatrix(getComputedStyle(document.querySelector('.swipe-top.swipe-hint')!).transform).m41 };
  });
  expect(label.shift).toBeGreaterThanOrEqual(label.needs);
});

test('the tabs say what they hold: My lists, and a line on Items', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('tab', { name: 'My lists', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'My lists', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My lists' })).toBeVisible();
  await page.getByRole('tab', { name: 'Items', exact: true }).click();
  await expect(page.getByText(/Everything you can put on a list, by category/)).toBeVisible();
});
