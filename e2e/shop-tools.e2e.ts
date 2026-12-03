import { expect, test } from '@playwright/test';
import { fresh, gridPoint, saved } from './helpers';

const store = {
  layouts: [{
    id: 's1', name: 'Shop', width: 20, height: 16,
    entrance: { x: 10, y: 15 }, checkout: { x: 16, y: 15 },
    places: [
      { kind: 'shelf', id: 'frozen', label: 'Frozen', x: 4, y: 2, orientation: 'vertical', length: 6, categories: ['frozen'] },
      { kind: 'shelf', id: 'dairy', label: 'Dairy', x: 8, y: 2, orientation: 'vertical', length: 6, categories: ['dairy_eggs'] },
    ],
    aisles: [{ id: 'a1', label: 'Aisle 1', x: 5, y: 2, w: 3, h: 6 }],
  }],
  activeLayout: 's1',
  products: [{ id: 'eggs', name: 'Eggs', categoryId: 'dairy_eggs' }],
  items: [{ id: 'i1', name: 'Eggs', productId: 'eggs', done: false }],
  display: { mapView: 'full' },
};

async function longPress(page: import('@playwright/test').Page, gx: number, gy: number) {
  await page.locator('.shop-map svg.map').scrollIntoViewIfNeeded();
  const p = await gridPoint(page, gx, gy);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
}

test('a long press offers tools for the shelf or the open floor, and Sections keeps that shelf', async ({ page }) => {
  await fresh(page, store);
  await longPress(page, 14, 10);
  const menu = page.getByRole('menu', { name: 'Map tools' });
  await expect(menu.getByRole('button', { name: 'Shelf' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Area' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Aisle brush' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Door' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Checkout' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Sections' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Area' }).click();
  await expect(page.locator('.shop-fit-bar').getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(page.locator('circle[aria-label^="Resize area"]')).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Resize' })).toHaveCount(0);
  await page.locator('.shop-fit-bar').getByRole('button', { name: 'Done' }).click();

  await longPress(page, 4, 4);
  await expect(menu.getByRole('button', { name: 'Sections' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Move' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Resize' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Turn' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Renumber' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Delete' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Shelf' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Sections' }).click();
  await expect(page.locator('.sec-ed-name')).toHaveText('Frozen');

  await page.locator('.sec-ed').getByRole('button', { name: 'Done' }).click();
  await longPress(page, 6, 4);
  await expect(menu.getByRole('button', { name: 'Sections' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Move' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Resize' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Renumber' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Cut aisles' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Area' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await longPress(page, 8, 4);
  await menu.getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await saved<{ places: { id: string }[] }[]>(page, 'layouts'))[0].places.some((p) => p.id === 'dairy')).toBe(false);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await saved<{ places: { id: string }[] }[]>(page, 'layouts'))[0].places.some((p) => p.id === 'dairy')).toBe(true);

  await longPress(page, 2, 12);
  await menu.getByRole('button', { name: 'Door' }).click();
  await expect.poll(async () => (await saved<{ entrance: { x: number; y: number } }[]>(page, 'layouts'))[0].entrance).toEqual({ x: 2, y: 12 });
  await longPress(page, 2, 10);
  await menu.getByRole('button', { name: 'Checkout' }).click();
  await expect.poll(async () => (await saved<{ checkout: { x: number; y: number } }[]>(page, 'layouts'))[0].checkout).toEqual({ x: 2, y: 10 });

  await longPress(page, 2, 8);
  await menu.getByRole('button', { name: 'Aisle brush' }).click();
  await expect(page.getByRole('button', { name: 'Paint and step 4 up' })).toBeVisible();
  await expect(page.locator('.build-sheet, .hint-card')).toHaveCount(0);
  await page.locator('.shop-fit-bar').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Paint and step 4 up' })).toHaveCount(0);
  await expect(page.locator('main .row', { hasText: 'Eggs' })).toBeVisible();
});

test('dragging shows the location’s category, glows a matching shelf, and a drop on open floor makes a small area', async ({ page }) => {
  await fresh(page, store);
  const row = page.locator('main .row', { hasText: 'Eggs' }).first();
  await row.scrollIntoViewIfNeeded();
  const from = await row.locator('.swipe-top').evaluate((top) => {
    const r = top.getBoundingClientRect();
    for (let x = r.left + 4; x < r.right - 4; x += 6) {
      const y = r.top + r.height / 2;
      const el = document.elementFromPoint(x, y);
      if (el && top.contains(el) && !el.closest('button, input, a, .stepper')) return { x, y };
    }
    return null;
  });
  expect(from).toBeTruthy();
  await page.mouse.move(from!.x, from!.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  const at = async (gx: number, gy: number) => page.evaluate(([x, y]) => {
    const svg = document.querySelector('.drop-overlay svg.map') as SVGSVGElement;
    const q = svg.createSVGPoint();
    q.x = x + 0.5;
    q.y = y + 0.5;
    const r = q.matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, [gx, gy]);
  const frozen = await at(4, 4);
  await page.mouse.move(frozen.x, frozen.y, { steps: 8 });
  await expect(page.locator('.drop-bar')).toContainText('Frozen');
  await expect(page.locator('.drop-bar .cat-chip')).toHaveText('Frozen Foods');
  await expect(page.locator('.cat-match')).toHaveCount(2);
  const floor = await at(14, 10);
  await page.mouse.move(floor.x, floor.y, { steps: 8 });
  await expect(page.locator('.drop-bar')).toContainText('Open floor');
  await page.mouse.up();
  await expect(page.locator('.row.checked')).toHaveCount(0);
  await expect.poll(async () => {
    const layouts = await saved<{ places: { id: string; kind: string; label: string; categories: string[]; w?: number; h?: number }[] }[]>(page, 'layouts');
    const area = layouts?.[0]?.places.find((p) => p.kind === 'area');
    const products = await saved<{ locations?: Record<string, string> }[]>(page, 'products');
    return area && products?.[0]?.locations?.s1?.includes(area.id)
      ? `${area.label}|${area.categories.join(',')}|${area.w}x${area.h}`
      : '';
  }).toBe('Dairy & Eggs|dairy_eggs|2x2');
});
