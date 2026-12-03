import { expect, test, type Page } from '@playwright/test';
import { fresh, gridPoint, saved } from './helpers';

/** A packed shop: the deli sits one square from a shelf, the way a real aisle map does. */
const store = {
  layouts: [{
    id: 's1', name: 'Shop', width: 24, height: 18,
    entrance: { x: 12, y: 17 }, checkout: { x: 18, y: 17 },
    places: [
      { kind: 'area', id: 'deli', label: 'Deli', x: 4, y: 4, w: 2, h: 2, categories: ['deli'] },
      { kind: 'shelf', id: 'frozen', label: 'Frozen', x: 7, y: 2, orientation: 'vertical', length: 10, categories: ['frozen'] },
      { kind: 'shelf', id: 'dairy', label: 'Dairy', x: 11, y: 2, orientation: 'vertical', length: 10, categories: ['dairy_eggs'] },
    ],
    aisles: [{ id: 'a1', label: 'Aisle 1', x: 8, y: 2, w: 3, h: 10 }],
  }],
  activeLayout: 's1',
  products: [{ id: 'eggs', name: 'Eggs', categoryId: 'dairy_eggs' }],
  items: [{ id: 'i1', name: 'Eggs', productId: 'eggs', done: false }],
  display: { mapView: 'full' },
};

type Place = { id: string; kind: string; label?: string; x: number; y: number; w?: number; h?: number; length?: number };
type Layout = { width: number; height: number; places: Place[]; aisles?: { label: string }[] };

async function layout(page: Page): Promise<Layout> {
  const layouts = await saved<Layout[]>(page, 'layouts');
  return layouts[0];
}

async function dragShop(page: Page, from: [number, number], to: [number, number]) {
  await page.locator('.shop-map svg.map').scrollIntoViewIfNeeded();
  const a = await gridPoint(page, ...from);
  const b = await gridPoint(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
}

test('areas move without corner handles, and a shelf resizes from the top', async ({ page }) => {
  await fresh(page, store);
  await page.locator('.shop-map svg.map').scrollIntoViewIfNeeded();
  const deli = await gridPoint(page, 4, 4);
  await page.mouse.move(deli.x, deli.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  const menu = page.getByRole('menu', { name: 'Map tools' });
  await expect(menu.getByRole('button', { name: 'Move' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Resize' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Move' }).click();
  await expect(page.locator('circle[aria-label^="Resize area"]')).toHaveCount(0);
  await page.locator('.shop-fit-bar').getByRole('button', { name: 'Done' }).click();

  const shelf = await gridPoint(page, 7, 4);
  await page.mouse.move(shelf.x, shelf.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await menu.getByRole('button', { name: 'Resize' }).click();
  await expect(page.locator('circle[aria-label="Resize shelf start"]')).toBeVisible();
  await expect(page.locator('circle[aria-label="Resize shelf end"]')).toBeVisible();

  // Drag the top end upward from the handle on the shelf. The chip sits above it. The bottom stays where it was.
  await dragShop(page, [7, 2], [7, 1]);
  await expect.poll(async () => {
    const frozen = (await layout(page)).places.find((p) => p.id === 'frozen')!;
    return { y: frozen.y, far: frozen.y + (frozen.length ?? 0) };
  }).toEqual({ y: 1, far: 12 });

  const l = await layout(page);
  expect(l.width).toBe(24);
  expect(l.height).toBe(18);
  expect(l.places.find((p) => p.id === 'dairy')).toMatchObject({ x: 11, y: 2, length: 10 });
});

test('renumber takes the aisles you tap, from a start number and a direction', async ({ page }) => {
  const numbered = {
    ...store,
    layouts: [{
      ...store.layouts[0],
      places: [
        { kind: 'shelf', id: 'l1', label: '1L', x: 6, y: 2, orientation: 'vertical', length: 8, categories: [] },
        { kind: 'shelf', id: 'r1', label: '1R', x: 9, y: 2, orientation: 'vertical', length: 8, categories: [] },
        { kind: 'shelf', id: 'l2', label: '2L', x: 11, y: 2, orientation: 'vertical', length: 8, categories: [] },
        { kind: 'shelf', id: 'r2', label: '2R', x: 14, y: 2, orientation: 'vertical', length: 8, categories: [] },
      ],
      aisles: [
        { id: 'a1', label: 'Aisle 1', x: 7, y: 2, w: 2, h: 8 },
        { id: 'a2', label: 'Aisle 2', x: 12, y: 2, w: 2, h: 8 },
      ],
    }],
  };
  await fresh(page, numbered);
  await page.locator('.shop-map svg.map').scrollIntoViewIfNeeded();
  const walk = await gridPoint(page, 7, 5);
  await page.mouse.move(walk.x, walk.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.getByRole('menu', { name: 'Map tools' }).getByRole('button', { name: 'Renumber' }).click();
  await page.locator('svg .aisle-sign', { hasText: 'Aisle 2' }).click();
  await page.getByLabel('Starting number').fill('5');
  await page.getByRole('button', { name: 'Right to left' }).click();
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => {
    const l = await layout(page);
    return {
      aisles: l.aisles?.map((a) => a.label),
      shelves: l.places.map((p) => p.label),
    };
  }).toEqual({
    aisles: ['Aisle 6', 'Aisle 5'],
    shelves: ['6L', '6R', '5L', '5R'],
  });
});
