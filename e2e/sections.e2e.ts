import { expect, test, type Page } from '@playwright/test';
import { enterBuildMode, fresh, noPageErrors, saved, tapMap } from './helpers';

const store = () => ({
  products: [
    { id: 'p1', name: 'Whole milk', categoryId: 'dairy_milk' },
    { id: 'p2', name: 'Pork chops', categoryId: 'meat_pork' },
  ],
  items: [
    { id: 'i1', name: 'Whole milk', productId: 'p1', done: false },
    { id: 'i2', name: 'Pork chops', productId: 'p2', done: false },
  ],
  layouts: [{
    id: 's1', name: 'Lone', width: 30, height: 30, entrance: { x: 1, y: 29 }, checkout: { x: 15, y: 29 },
    places: [
      { kind: 'shelf', id: 'L', label: 'Left', orientation: 'vertical', x: 12, y: 8, length: 10, categories: ['produce', 'meat_pork'] },
      { kind: 'shelf', id: 'R', label: 'Right', orientation: 'vertical', x: 14, y: 8, length: 10, categories: ['canned_jarred'] },
    ],
    aisles: [{ id: 'a', label: 'Aisle 1', x: 13, y: 8, w: 1, h: 10 }],
  }],
  activeLayout: 's1',
});

/** Picks something up by pointer and lets go on a target, going through a drag (not a tap). */
async function dragTo(page: Page, from: string, to: (page: Page) => Promise<{ x: number; y: number }>) {
  const el = page.locator(from).first();
  await el.scrollIntoViewIfNeeded();
  const r = (await el.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width / 2 + 20, r.y + 20, { steps: 3 });
  const t = await to(page);
  await page.mouse.move(t.x, t.y, { steps: 6 });
  await page.mouse.up();
}
const centre = (selector: string, fy = 0.5) => async (page: Page) => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height * fy };
};

async function openEditor(page: Page) {
  await page.addInitScript(() => { /* nothing */ });
  await fresh(page, store());
  await enterBuildMode(page);
  await tapMap(page, 12, 13);
  await page.getByRole('toolbar', { name: 'Change Left' }).getByRole('button', { name: /^Sections/ }).click();
  await expect(page.locator('.sec-ed')).toBeVisible();
}

test('section editor: the aisle side as sections; Left/Right toggle; categories dragged between sections', async ({ page }) => {
  const ok = noPageErrors(page);
  await openEditor(page);
  await expect(page.locator('.sec-ed h3')).toContainText('Aisle 1 – Left side');
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat & Seafood/]);
  await expect(page.locator('.sec-ed-chip')).toHaveText(['Pork']);
  await page.getByRole('button', { name: 'Right side' }).click();
  await expect(page.locator('.sec-ed h3')).toContainText('Right side');
  await expect(page.locator('.sec-ed-band')).toHaveText([/Canned/]);
  await page.getByRole('button', { name: 'Left side' }).click();

  // Dairy between Produce and Meat: a new section.
  await dragTo(page, '[data-src="cat:dairy_eggs"]', centre('[data-gap="1"]', 0.5));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Dairy/, /Meat/]);
  expect((await saved<any[]>(page, 'layouts'))[0].places[0].categories).toEqual(['produce', 'dairy_eggs', 'meat_pork']);

  // A subcategory dropped on its own section becomes a chip.
  await page.locator('.sec-ed-more[aria-label*="Meat"]').click();
  await dragTo(page, '[data-src="sub:meat_beef"]', centre('[data-sec="2"] .sec-ed-band'));
  await expect(page.locator('[data-sec="2"] .sec-ed-chip')).toHaveText(['Pork', 'Beef']);

  // Undo puts it back.
  await page.locator('.sec-ed-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('[data-sec="2"] .sec-ed-chip')).toHaveText(['Pork']);
  ok();
});

test('section editor: list items go on any section, make a section when dropped between, and never go in the cart', async ({ page }) => {
  const ok = noPageErrors(page);
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();

  // Milk dropped on the Produce section: out of place, so a chip of its own with a tag.
  await dragTo(page, '[data-src="item:i1"]', centre('[data-sec="0"] .sec-ed-band'));
  await expect(page.locator('[data-sec="0"] .sec-ed-chip.stray')).toContainText('Whole milk');
  await expect(page.locator('[data-sec="0"] .sec-ed-chip.stray .tag')).toHaveText('Dairy & Eggs');
  let products = await saved<any[]>(page, 'products');
  expect(products.find((p) => p.id === 'p1').locations.s1).toMatch(/^L@/);
  const l = (await saved<any[]>(page, 'layouts'))[0].places[0];
  expect(l.categories).toEqual(['produce', 'meat_pork']);
  expect(l.hides).toContain('dairy_milk');

  // Pork chops dropped in a gap beside Meat: saved on that section, no twin.
  await dragTo(page, '[data-src="item:i2"]', centre('[data-gap="2"]'));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/]);

  // Nothing was checked off.
  const items = await saved<any[]>(page, 'items');
  expect(items.every((i) => i.done === false)).toBe(true);
  ok();
});

test('section editor: an item dropped in a gap starts a section of its kind', async ({ page }) => {
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  await dragTo(page, '[data-src="item:i1"]', centre('[data-gap="2"]'));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/, /Dairy/]);
  await expect(page.locator('[data-sec="2"] .sec-ed-chip')).toHaveText(['Milk']);
  expect((await saved<any[]>(page, 'layouts'))[0].places[0].categories).toEqual(['produce', 'meat_pork', 'dairy_milk']);
});

test('section editor list: search stays at the top; items whose kind is on this shelf are outlined and last', async ({ page }) => {
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  // Pork chops (meat_pork) is on this shelf; Whole milk is not. The outlined one comes last.
  await expect(page.locator('.sec-ed-grab b')).toHaveText(['Whole milk', 'Pork chops']);
  await expect(page.locator('.sec-ed-grab.here b')).toHaveText(['Pork chops']);
  const search = page.getByRole('searchbox', { name: 'Search your list' });
  await expect(search).toBeVisible();
  await search.fill('mil');
  await expect(page.locator('.sec-ed-grab b')).toHaveText(['Whole milk']);
  await search.fill('zzz');
  await expect(page.getByText('No items match')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.locator('.sec-ed-grab b')).toHaveCount(2);
});

test('setup checklist: door, aisles drawn, aisles numbered (Show me, Number them, Undo), shelves stocked (Stock them)', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 30, height: 30, entrance: { x: 1, y: 29 }, checkout: { x: 15, y: 29 },
      places: [
        { kind: 'shelf', id: 'A', label: 'A', orientation: 'vertical', x: 10, y: 8, length: 10, categories: ['produce'] },
        { kind: 'shelf', id: 'B', label: 'B', orientation: 'vertical', x: 13, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'C', label: 'C', orientation: 'vertical', x: 16, y: 8, length: 10, categories: [] },
      ],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  await page.locator('.build-sheet-peek').click();
  const card = page.getByRole('region', { name: 'Set up your store' });
  await expect(card).toContainText('2 of 4');
  await expect(card).toContainText('2 aisles without a number.');
  await expect(card).toContainText('2 shelves or area still empty.');

  // Show me points at the unnumbered aisles on the map, then the sheet closes so they can be seen.
  await card.getByRole('button', { name: 'Show me' }).first().click();
  await expect(page.locator('svg.map .map-ghost.lane')).toHaveCount(2);
  await page.locator('.build-sheet').getByRole('tab', { name: /^Store/ }).click();
  await expect(page.locator('.build-sheet').getByRole('tab', { name: /^Store/ }).locator('.tab-badge')).toHaveText('2');

  // Number them: one change, with Undo.
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Number them' }).click();
  expect(((await saved<any[]>(page, 'layouts'))[0].aisles as any[]).map((a) => a.label)).toEqual(['Aisle 1', 'Aisle 2']);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect((await saved<any[]>(page, 'layouts'))[0].aisles ?? []).toHaveLength(0);
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Number them' }).click();
  await expect(page.getByRole('region', { name: 'Set up your store' })).toContainText('3 of 4');

  // Stock them opens the Section Editor on the first empty shelf.
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Stock them' }).click();
  await expect(page.locator('.sec-ed')).toBeVisible();
  ok();
});
