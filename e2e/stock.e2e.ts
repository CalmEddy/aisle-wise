import { expect, test, type Page } from '@playwright/test';
import { fresh, goTab, noPageErrors, saved } from './helpers';

/** A new typical store, on the Stores tab with the stocking editor open. */
async function stocking(page: Page) {
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await goTab(page, 'Stores');
  await page.getByRole('button', { name: 'Stock shelves' }).click();
  await expect(page.getByRole('region', { name: 'Stock the shelves' })).toBeVisible();
}

const corner = async (page: Page) => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner');

/** A vertical aisle shelf, long enough to drop on, with its sections as saved. */
async function aisleShelf(page: Page, skip: string[] = []) {
  const l = await corner(page);
  return l.places.find((p: any) => p.kind === 'shelf' && p.orientation === 'vertical' && p.length >= 10 && p.categories.length >= 1 && !skip.includes(p.id));
}

/** The screen point a fraction of the way down a vertical shelf. */
async function onShelf(page: Page, shelf: { x: number; y: number; length: number }, t: number) {
  return page.evaluate(([x, y, len, f]) => {
    const svg = document.querySelector('svg.map') as SVGSVGElement;
    svg.scrollIntoView({ block: 'start' });
    const q = svg.createSVGPoint();
    q.x = x + 0.5;
    q.y = y + len * f;
    const r = q.matrixTransform(svg.getScreenCTM()!);
    return { x: r.x, y: r.y };
  }, [shelf.x, shelf.y, shelf.length, t]);
}

const chipCentre = async (page: Page, key: string) => {
  const chip = page.locator(`[data-chip="${key}"]`);
  const box = await chip.boundingBox();
  return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 };
};

test('drag Cereal onto a shelf section: it takes that section’s place, and Undo puts it back', async ({ page }) => {
  const ok = noPageErrors(page);
  await stocking(page);
  const shelf = await aisleShelf(page);
  const was = [...shelf.categories];
  const to = await onShelf(page, shelf, 0.5 / was.length);
  const from = await chipCentre(page, 'cat:breakfast_cereal');
  // Both are on screen at once on a phone, or the drag couldn't happen.
  expect(to.y).toBeGreaterThan(0);
  expect(to.y).toBeLessThan(760);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.locator('.stock-hint')).toContainText(/Breakfast & Cereal replaces/);
  await expect(page.locator('svg.map .stock-target.replace')).toBeVisible();
  await page.mouse.up();

  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories[0]).toBe('breakfast_cereal');
  const after = (await corner(page)).places.find((p: any) => p.id === shelf.id);
  expect(after.categories).toEqual(['breakfast_cereal', ...was.slice(1)]);
  expect(after.hides).toContain(was[0]);
  await expect(page.locator('.toast')).toContainText(/Breakfast & Cereal replaces/);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories).toEqual(was);
  ok();
});

test('tap a category, then a shelf: it goes on that one shelf only, and the chip lets go', async ({ page }) => {
  const ok = noPageErrors(page);
  await stocking(page);
  const a = await aisleShelf(page);
  const b = await aisleShelf(page, [a.id]);
  const chip = page.locator('[data-chip="cat:breakfast_cereal"]');
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  await expect(page.locator('.stock-hint')).toContainText('Tap a shelf to put Breakfast & Cereal there');
  const withCereal = async () => (await corner(page)).places.filter((p: any) => p.categories.includes('breakfast_cereal')).map((p: any) => p.id);
  const pa = await onShelf(page, a, 0.5 / a.categories.length);
  await page.mouse.click(pa.x, pa.y);
  await expect.poll(withCereal).toContain(a.id);
  const before = await withCereal();
  // The chip is no longer active, so tapping another shelf only opens it.
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  const pb = await onShelf(page, b, 0.5 / b.categories.length);
  await page.mouse.click(pb.x, pb.y);
  await expect(page.getByRole('group', { name: 'Selected section' })).toBeVisible();
  expect(await withCereal()).toEqual(before);

  // Tap the shelf it is on: each section has its own × to take it off.
  await page.mouse.click(pa.x, pa.y);
  const on = page.getByRole('group', { name: /^On / });
  await on.getByRole('button', { name: /Take Breakfast & Cereal off/ }).click();
  await expect.poll(async () => (await corner(page)).places.find((x: any) => x.id === a.id).categories).not.toContain('breakfast_cereal');
  ok();
});

test('a section can be dragged off a shelf, onto bare floor or the chips, even right after tapping a chip', async ({ page }) => {
  const ok = noPageErrors(page);
  await stocking(page);
  const a = await aisleShelf(page);
  const n = a.categories.length;
  // A chip is tapped (and left unplaced): it must not get in the way of dragging a section.
  await page.locator('[data-chip="cat:breakfast_cereal"]').click();
  const from = await onShelf(page, a, 0.5 / n);
  const floor = await page.evaluate(() => {
    const svg = document.querySelector('svg.map') as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    return { x: r.left + r.width * 0.5, y: r.bottom - 4 };
  });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(floor.x, floor.y, { steps: 8 });
  await expect(page.locator('.stock-hint')).toContainText(/Let go to take .* off/);
  await page.mouse.up();
  await expect.poll(async () => (await corner(page)).places.find((x: any) => x.id === a.id).categories.length).toBe(n - 1);
  ok();
});

test('items saved on a shelf for what was replaced go by their kind again', async ({ page }) => {
  await stocking(page);
  const shelf = await aisleShelf(page);
  const l = await corner(page);
  const kind = 'pet';
  // An item of a kind the shelf doesn't stock, saved on it: the shelf shows a section for it.
  await page.evaluate(([layoutId, placeId, categoryId]) => {
    const products = JSON.parse(localStorage.getItem('aw.products') ?? '[]');
    products.push({ id: 'p-test', name: 'Test thing', categoryId, locations: { [layoutId]: placeId } });
    localStorage.setItem('aw.products', JSON.stringify(products));
  }, [l.id, shelf.id, kind]);
  await page.reload();
  await goTab(page, 'Stores');
  await page.getByRole('button', { name: 'Stock shelves' }).click();
  const fresh0 = (await corner(page)).places.find((p: any) => p.id === shelf.id);
  // Its section is the last one.
  const n = fresh0.categories.length + 1;
  const to = await onShelf(page, fresh0, (n - 0.5) / n);
  const from = await chipCentre(page, 'cat:breakfast_cereal');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.locator('.stock-hint')).toContainText('replaces Pet Supplies');
  await page.mouse.up();
  // The item that was saved on it stays on the shelf: it was never taken off.
  await expect(page.locator('.toast')).not.toContainText(/follow/);
  const product = (await saved<any[]>(page, 'products')).find((p) => p.id === 'p-test');
  expect(product.locations?.[l.id]).toBeDefined();
});

test('Change place puts the item in a section of its kind, with Undo', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  // The shelf furthest left, so it's in view on the phone's picker map.
  const shelf = (await corner(page)).places
    .filter((p: any) => p.kind === 'shelf' && p.orientation === 'vertical' && p.length >= 10 && p.categories.length >= 1 && !p.back)
    .sort((a: any, b: any) => a.x - b.x)[0];
  const was = [...shelf.categories];
  // A shelf that doesn't stock cereal.
  expect(was).not.toContain('breakfast_cereal');
  await page.getByLabel('Item to add').first().fill('Cheerios');
  await page.getByLabel('Item to add').first().press('Enter');
  await page.getByRole('button', { name: /More options for Cheerios/ }).first().click();
  await page.getByRole('button', { name: /Change place on the map/ }).click();
  const dialog = page.getByRole('dialog', { name: /Where is Cheerios/ });
  const tap = async (t: number) => {
    const p = await page.evaluate(([x, y, len, f]) => {
      const svg = document.querySelector('.spot-picker svg.map') as SVGSVGElement;
      svg.scrollIntoView({ block: 'center' });
      const q = svg.createSVGPoint();
      q.x = x + 0.5; q.y = y + len * f;
      const r = q.matrixTransform(svg.getScreenCTM()!);
      return { x: r.x, y: r.y };
    }, [shelf.x, shelf.y, shelf.length, t]);
    await page.mouse.click(p.x, p.y);
  };
  // It opens on the shelf the app guessed (a cereal one): back out to the whole store.
  const whole = dialog.getByRole('button', { name: 'Whole store' });
  if (await whole.count()) await whole.click();
  // One tap puts Cheerios in a section of its kind. The shelf's other sections stay.
  await tap(0.5 / was.length);
  await expect(page.locator('.sec-ed')).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(/Cheerios:/);
  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories.length).toBe(was.length + 1);
  expect((await corner(page)).places.find((p: any) => p.id === shelf.id).categories[0]).toBe(was[0]);
  const store = await corner(page);
  const cheerios = (await saved<any[]>(page, 'products')).find((p) => p.name === 'Cheerios');
  expect(cheerios.locations?.[store.id]).toMatch(new RegExp(`^${shelf.id}@`));
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories).toEqual(was);
  ok();
});

test('the Items tab picker offers the same: make that section the item’s kind, with Undo', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill('Corner');
  await page.getByRole('button', { name: 'Create typical store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  const shelf = (await corner(page)).places
    .filter((p: any) => p.kind === 'shelf' && p.orientation === 'vertical' && p.length >= 10 && p.categories.length >= 1 && !p.back)
    .sort((a: any, b: any) => a.x - b.x)[0];
  const was = [...shelf.categories];
  expect(was).not.toContain('breakfast_bars');

  await goTab(page, 'Items');
  await page.getByRole('button', { name: 'Items', exact: true }).click();
  await page.getByLabel('Search or add grocery items').fill('Granola bars');
  await page.locator('.item-entry .product-row', { hasText: 'Granola bars' }).first().click();
  await page.locator('.item-editor').getByRole('button', { name: 'Map', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: /Where is Granola bars/ });
  const whole = dialog.getByRole('button', { name: 'Whole store' });
  if (await whole.count()) await whole.click();
  const tap = async () => {
    const p = await page.evaluate(([x, y, len, f]) => {
      const svg = document.querySelector('.spot-picker svg.map') as SVGSVGElement;
      svg.scrollIntoView({ block: 'center' });
      const q = svg.createSVGPoint();
      q.x = x + 0.5; q.y = y + len * f;
      const r = q.matrixTransform(svg.getScreenCTM()!);
      return { x: r.x, y: r.y };
    }, [shelf.x, shelf.y, shelf.length, 0.5 / was.length]);
    await page.mouse.click(p.x, p.y);
  };
  await tap();
  await dialog.getByRole('button', { name: 'Save this spot' }).click();
  await expect(page.locator('.toast')).toContainText(/Granola bars is .+, shelved with /);
  await page.locator('.toast').getByRole('button', { name: /^Make it / }).click();
  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories[1]).toBe('breakfast_bars');
  await expect(page.locator('.toast')).toContainText(/added beside/);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await corner(page)).places.find((p: any) => p.id === shelf.id).categories).toEqual(was);
  ok();
});
