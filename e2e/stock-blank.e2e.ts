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

/** The screen point a fraction of the way along the back wall shelf. */
async function onWall(page: any, l: any, f: number) {
  const wall = l.places.find((p: any) => p.id === 'g-wall-back-shelf');
  return page.evaluate(([x, y, len, fr]: number[]) => {
    const svg = document.querySelector('svg.map') as SVGSVGElement;
    svg.scrollIntoView({ block: 'center' });
    const q = svg.createSVGPoint();
    q.x = x + len * fr;
    q.y = y + 0.5;
    const r = q.matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, [wall.x, wall.y, wall.length, f]);
}

async function startBlank(page: any) {
  await fresh(page);
  await addItems(page, 'Milk');
  await addItems(page, 'Apples');
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  await page.locator('.map-ghost.tappable').nth(1).dispatchEvent('click');
  await page.getByRole('region', { name: 'Which way round is your store?' }).getByRole('button', { name: 'Aisle 1 and Produce on the left' }).click();
  await expect(page.getByRole('region', { name: 'Stock the shelves' })).toBeVisible();
}
const layoutOf = async (page: any) => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner');

test('the first stocking comes with a tour: Back and Next step through it, and it can be skipped', async ({ page }) => {
  await startBlank(page);
  const tour = page.getByRole('region', { name: 'Stocking tour' });
  await expect(tour).toContainText('1 of 5');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Put more than one on a shelf');
  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour).toContainText('1 of 5');
  for (let i = 0; i < 4; i++) await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Fine-tune with Edit map');
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);
  // It comes back from the header.
  await page.getByRole('button', { name: 'Tour' }).click();
  await expect(tour).toBeVisible();
  await tour.getByRole('button', { name: 'Skip the tour' }).click();
  await expect(tour).toHaveCount(0);
});

test('more than one kind goes on a shelf, a mistake comes off, and Undo puts it back', async ({ page }) => {
  await startBlank(page);
  await page.getByRole('region', { name: 'Stocking tour' }).getByRole('button', { name: 'Skip the tour' }).click();
  const drop = async (chip: string, f: number) => {
    const l = await layoutOf(page);
    const to = await onWall(page, l, f);
    const box = (await page.locator(`[data-chip="${chip}"]`).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  };
  const cats = async () => (await layoutOf(page)).places.find((p: any) => p.id === 'g-wall-back-shelf').categories;
  await drop('cat:dairy_eggs', 0.5);
  await expect.poll(cats).toEqual(['dairy_eggs']);
  // Dropped on the middle of the section it goes beside it, not over it.
  await drop('cat:produce', 0.3);
  await expect.poll(async () => [...(await cats())].sort()).toEqual(['dairy_eggs', 'produce']);

  // Take one off: tap its section, then Take off.
  const l = await layoutOf(page);
  const at = await onWall(page, l, 0.1);
  await page.mouse.click(at.x, at.y);
  await page.getByRole('group', { name: 'Selected section' }).getByRole('button', { name: 'Take off' }).click();
  await expect.poll(async () => (await cats()).length).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect.poll(async () => (await cats()).length).toBe(2);
});

test('items from the list drop on a shelf: the spot is saved, the shelf takes its kind, Undo takes both back', async ({ page }) => {
  await startBlank(page);
  await page.getByRole('region', { name: 'Stocking tour' }).getByRole('button', { name: 'Skip the tour' }).click();
  await page.getByRole('button', { name: /Your list/ }).click();
  const to = await onWall(page, await layoutOf(page), 0.5);
  const box = (await page.locator('[data-chip^="item:"]', { hasText: 'Milk' }).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.locator('.stock-hint')).toContainText(/save Milk here/);
  await page.mouse.up();
  const milk = async () => (await saved<any[]>(page, 'products')).find((p) => p.name === 'Milk');
  const id = (await layoutOf(page)).id;
  await expect.poll(async () => (await milk()).locations?.[id]).toMatch(/^g-wall-back-shelf@/);
  expect((await layoutOf(page)).places.find((p: any) => p.id === 'g-wall-back-shelf').categories.length).toBe(1);
  await page.getByRole('button', { name: 'Undo' }).first().click();
  await expect.poll(async () => (await milk()).locations?.[id]).toBeUndefined();
  expect((await layoutOf(page)).places.find((p: any) => p.id === 'g-wall-back-shelf').categories).toEqual([]);
});
