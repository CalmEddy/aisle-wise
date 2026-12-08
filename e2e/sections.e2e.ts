import { expect, test, type Page } from '@playwright/test';
import { enterBuildMode, fresh, noPageErrors, pickTool, saved, tapMap } from './helpers';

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
  await pickTool(page, 'Sections');
  await expect(page.locator('.sec-ed')).toBeVisible();
  await expect(page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Map' })).toHaveAttribute('aria-selected', 'true');
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Categories' }).click();
}

test('section editor: the aisle side as sections; ‹ › steps between sides; categories dragged between sections', async ({ page }) => {
  const ok = noPageErrors(page);
  await openEditor(page);
  await expect(page.locator('.sec-ed h3')).toContainText('Aisle 1 – Left side');
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat & Seafood/]);
  // No chips for what a section lists: only items shelved out of place show under a section.
  await expect(page.locator('.sec-ed-chip')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Right side' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next shelf' }).click();
  await expect(page.locator('.sec-ed h3')).toContainText('Right side');
  await expect(page.locator('.sec-ed-band')).toHaveText([/Canned/]);
  await page.getByRole('button', { name: 'Previous shelf' }).click();

  // Dairy between Produce and Meat: a new section.
  await dragTo(page, '[data-src="cat:dairy_eggs"]', centre('[data-gap="1"]', 0.5));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Dairy/, /Meat/]);
  expect((await saved<any[]>(page, 'layouts'))[0].places[0].categories).toEqual(['produce', 'dairy_eggs', 'meat_pork']);

  // A subcategory dropped on its own section becomes a chip.
  await page.locator('.sec-ed-more[aria-label*="Meat"]').click();
  await dragTo(page, '[data-src="sub:meat_beef"]', centre('[data-sec="2"] .sec-ed-band'));
  await expect.poll(async () => (await saved<any[]>(page, 'layouts'))[0].places[0].categories).toEqual(['produce', 'dairy_eggs', 'meat_pork', 'meat_beef']);
  await expect(page.locator('.sec-ed-chip')).toHaveCount(0);

  // Undo puts it back.
  await page.locator('.sec-ed-toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await saved<any[]>(page, 'layouts'))[0].places[0].categories).toEqual(['produce', 'dairy_eggs', 'meat_pork']);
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

  // Saved items opens a scrollable list of what is on this shelf.
  await page.locator('.sec-ed-badge').first().click();
  const savedList = page.getByRole('dialog', { name: /^Saved in / });
  await expect(savedList).toContainText(/Whole milk|Pork chops/);
  await savedList.getByRole('button', { name: 'Close window' }).click();
  await expect(savedList).toHaveCount(0);
  ok();
});

test('section editor: an item dropped in a gap starts a section of its kind', async ({ page }) => {
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  await dragTo(page, '[data-src="item:i1"]', centre('[data-gap="2"]'));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/, /Dairy/]);
  // A section made by an item is the whole category, and only there while items are saved on it.
  await expect(page.locator('[data-sec="2"] .sec-ed-chip')).toHaveCount(0);
  await expect(page.locator('[data-sec="2"] .sec-ed-kept')).toContainText('While stocked');
  await expect(page.locator('[data-sec="0"] .sec-ed-kept')).toContainText('Pinned');
  const place = (await saved<any[]>(page, 'layouts'))[0].places[0];
  expect(place.categories).toEqual(['produce', 'meat_pork', 'dairy_eggs']);
  expect(place.auto).toEqual(['dairy_eggs']);
  // Pin it: it no longer depends on the item.
  await page.locator('[data-sec="2"] .sec-ed-kept').click();
  await expect(page.locator('[data-sec="2"] .sec-ed-kept')).toContainText('Pinned');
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

test('section editor list: items in the cart sit under the shopping list', async ({ page }) => {
  const data = store();
  data.products.push({ id: 'p3', name: 'Bread', categoryId: 'bakery_bread' });
  data.items.push({ id: 'i3', name: 'Bread', productId: 'p3', done: true });
  await fresh(page, data);
  await enterBuildMode(page);
  await tapMap(page, 12, 13);
  await pickTool(page, 'Sections');
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  const body = page.locator('.sec-ed-body');
  await expect(body.locator('.sec-ed-items').first().locator('.sec-ed-grab b')).toHaveText(['Whole milk', 'Pork chops']);
  const cart = body.locator('.sec-ed-cart-list');
  await expect(cart.locator('summary')).toHaveText('In the cart (1)');
  await expect(cart).toHaveJSProperty('open', true);
  await expect(cart.locator('.sec-ed-grab b')).toHaveText(['Bread']);
  await cart.locator('summary').click();
  await expect(cart).toHaveJSProperty('open', false);
});

test('setup checklist: door, aisles drawn, aisles numbered (Show me, Number them, Undo), shelves stocked (Sections)', async ({ page }) => {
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
  await page.getByRole('button', { name: /^Setup 2 of 4/ }).click();
  const card = page.getByRole('region', { name: 'Set up your store' });
  await expect(card).toContainText('2 of 4');
  await expect(card).toContainText('2 aisles without a number.');
  await expect(card).toContainText('2 shelves or area still empty.');

  // Show me points at the unnumbered aisles on the map, and the card gets out of the way so they can be seen.
  await card.getByRole('button', { name: 'Show me' }).first().click();
  await expect(page.locator('svg.map .map-ghost.lane')).toHaveCount(2);
  await expect(page.getByRole('dialog', { name: 'Map settings' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Setup 2 of 4/ }).click();

  // Number them: one change, with Undo.
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Number them' }).click();
  expect(((await saved<any[]>(page, 'layouts'))[0].aisles as any[]).map((a) => a.label)).toEqual(['Aisle 1', 'Aisle 2']);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect((await saved<any[]>(page, 'layouts'))[0].aisles ?? []).toHaveLength(0);
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Number them' }).click();
  await expect(page.getByRole('region', { name: 'Set up your store' })).toContainText('3 of 4');

  // Sections opens the Section Editor on the first empty shelf.
  await page.getByRole('region', { name: 'Set up your store' }).getByRole('button', { name: 'Sections', exact: true }).click();
  await expect(page.locator('.sec-ed')).toBeVisible();
  ok();
});

test('section editor: ✕ on a section takes it off the shelf; search finds categories and items and opens them; Escape leaves', async ({ page }) => {
  await openEditor(page);
  // Searching an item's name ("milk") scrolls to its category row with the subcategory chips open.
  const find = page.getByRole('combobox', { name: 'Find another category' });
  await find.fill('whole milk');
  await expect(page.getByRole('option', { name: /Whole milk/ })).toBeVisible();
  // Enter picks the first match. A tap on a row inside the scrolling drawer is covered on a short phone.
  await find.press('Enter');
  await expect(page.locator('[data-chip="dairy_milk"]')).toBeVisible();
  await expect(page.locator('[data-chip="dairy_milk"]')).toHaveAttribute('aria-pressed', 'true');
  // Searching a category name does the same.
  await find.fill('Beef');
  await expect(page.getByRole('option', { name: /Beef/ }).first()).toBeVisible();
  await find.press('Enter');
  await expect(page.locator('[data-chip="meat_beef"]')).toBeVisible();

  // The ✕ in the section's corner removes it, with Undo.
  await page.getByRole('button', { name: 'Remove Produce from the shelf' }).click();
  await expect(page.locator('.sec-ed-band')).toHaveText([/Meat/]);
  await page.locator('.sec-ed-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/]);

  // Escape lets go one layer at a time: the notice, what's picked up, then the editor.
  await page.keyboard.press('Escape');
  await expect(page.locator('.sec-ed-toast')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sec-ed')).toHaveCount(0);
});

test('section editor list: ticking an item arms it for dragging', async ({ page }) => {
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  const box = page.getByRole('checkbox', { name: 'Select Whole milk to move' });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(page.locator('[data-src="item:i1"]')).toHaveClass(/picked/);
});

test('section editor: an item shelved out of place moves to the section for its kind once there is one, and removing a section keeps its items', async ({ page }) => {
  const ok = noPageErrors(page);
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  // Milk dropped on Produce: a chip of its own, there is no Dairy section yet.
  await dragTo(page, '[data-src="item:i1"]', centre('[data-sec="0"] .sec-ed-band'));
  await expect(page.locator('[data-sec="0"] .sec-ed-chip.stray')).toContainText('Whole milk');

  // A Dairy section is added: the milk goes into it by itself, and is no longer a chip.
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Categories' }).click();
  await dragTo(page, '[data-src="cat:dairy_eggs"]', centre('[data-gap="1"]', 0.5));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Dairy/, /Meat/]);
  await expect(page.locator('.sec-ed-chip')).toHaveCount(0);
  await expect(page.locator('[data-sec="1"] .sec-ed-badge')).toHaveText('1 saved');
  await expect(page.locator('[data-sec="0"] .sec-ed-badge')).toHaveCount(0);

  // Taking Dairy off the shelf does not take the milk off: it goes to the section beside it.
  await page.getByRole('button', { name: /^Remove Dairy.* from the shelf/ }).click();
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/]);
  await expect(page.locator('.sec-ed-chip.stray')).toContainText('Whole milk');
  const milk = (await saved<any[]>(page, 'products')).find((p) => p.id === 'p1');
  expect(milk.locations.s1).toMatch(/^L@/);
  ok();
});

test('section editor: a section made by items goes when its last item goes; the saved list opens on top of the tray', async ({ page }) => {
  const ok = noPageErrors(page);
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  await dragTo(page, '[data-src="item:i1"]', centre('[data-gap="2"]'));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/, /Dairy/]);

  // The saved list is a card over everything, the tray included.
  await page.locator('[data-sec="2"] .sec-ed-badge').click();
  const card = page.getByRole('dialog', { name: 'Saved in Dairy & Eggs' });
  await expect(card).toContainText('Whole milk');
  const b = (await card.boundingBox())!;
  const top = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[role="dialog"]'), { x: b.x + b.width / 2, y: b.y + b.height / 2 });
  expect(top).toBe(true);
  await card.getByRole('button', { name: 'Forget' }).click();
  // Its last item is gone, so is the section.
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/]);
  const place = (await saved<any[]>(page, 'layouts'))[0].places[0];
  expect(place.categories).toEqual(['produce', 'meat_pork']);
  expect(place.auto).toBeUndefined();
  ok();
});

test('Done sits top right on every editing mode, and a window closes with ✕', async ({ page }) => {
  await openEditor(page);
  const vw = page.viewportSize()!.width;
  const edge = async (loc: ReturnType<Page['locator']>) => { const r = (await loc.boundingBox())!; return r.x + r.width; };
  const sec = page.locator('.sec-ed').getByRole('button', { name: 'Done' });
  expect(await edge(sec)).toBeGreaterThan(vw - 24);
  expect((await sec.boundingBox())!.y).toBeLessThan(90);
  await sec.click();
  const build = page.locator('.build-top').getByRole('button', { name: 'Done' });
  expect(await edge(build)).toBeGreaterThan(vw - 24);
  expect((await build.boundingBox())!.y).toBeLessThan(90);
});

test('section editor: the header button lists every saved item by section, and the pin toggle sits on the section bar', async ({ page }) => {
  await openEditor(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'List' }).click();
  await dragTo(page, '[data-src="item:i1"]', centre('[data-gap="2"]'));
  await dragTo(page, '[data-src="item:i2"]', centre('[data-sec="1"] .sec-ed-band'));
  await expect(page.locator('.sec-ed-band')).toHaveText([/Produce/, /Meat/, /Dairy/]);
  // The toggle is inside the bar, not under it.
  const band = (await page.locator('[data-sec="2"] .sec-ed-band').boundingBox())!;
  const kept = (await page.locator('[data-sec="2"] .sec-ed-kept').boundingBox())!;
  expect(kept.y + kept.height).toBeLessThanOrEqual(band.y + band.height + 1);
  await page.getByRole('button', { name: 'All saved items' }).click();
  const card = page.getByRole('dialog', { name: 'All saved items' });
  await expect(card.locator('.sec-head')).toHaveText(['Meat & Seafood', 'Dairy & Eggs']);
  await expect(card.locator('li:not(.sec-head) .name')).toHaveText(['Pork chops', 'Whole milk']);
});
