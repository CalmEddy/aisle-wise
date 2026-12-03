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

type Place = { id: string; kind: string; x: number; y: number; w?: number; h?: number; length?: number };
type Layout = { width: number; height: number; places: Place[] };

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

test('dragging an area handle changes it by about the finger travel', async ({ page }) => {
  await fresh(page, store);
  await page.locator('.shop-map svg.map').scrollIntoViewIfNeeded();
  const start = await gridPoint(page, 4, 4);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await page.getByRole('menu', { name: 'Map tools' }).getByRole('button', { name: 'Resize' }).click();
  await expect(page.locator('circle[aria-label="Resize area se"]')).toBeVisible();

  // One square down and right, into the open cell beside the deli.
  await dragShop(page, [5, 5], [6, 6]);
  await expect.poll(async () => {
    const area = (await layout(page)).places.find((p) => p.id === 'deli')!;
    return { w: area.w, h: area.h, x: area.x, y: area.y };
  }).toEqual({ x: 4, y: 4, w: 3, h: 3 });

  // Several squares up and left, across open floor. The area follows the
  // finger and the store does not grow, so the shelves stay put.
  await dragShop(page, [4, 4], [0, 0]);
  await expect.poll(async () => {
    const area = (await layout(page)).places.find((p) => p.id === 'deli')!;
    return { x: area.x, y: area.y, w: area.w, h: area.h };
  }).toEqual({ x: 0, y: 0, w: 7, h: 7 });

  // A long pull down, alongside the shelves. The deli lengthens and stops
  // against them instead of shoving them out of the way.
  await dragShop(page, [6, 6], [6, 12]);
  await expect.poll(async () => {
    const area = (await layout(page)).places.find((p) => p.id === 'deli')!;
    return { x: area.x, y: area.y, w: area.w, h: area.h };
  }).toEqual({ x: 0, y: 0, w: 7, h: 13 });

  const l = await layout(page);
  expect(l.width).toBe(24);
  expect(l.height).toBe(18);
  expect(l.places.find((p) => p.id === 'frozen')).toMatchObject({ x: 7, y: 2, length: 10 });
  expect(l.places.find((p) => p.id === 'dairy')).toMatchObject({ x: 11, y: 2, length: 10 });
});
