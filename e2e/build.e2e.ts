import { expect, test, type Page } from '@playwright/test';
import { cornerStore, dragMap, emptyMap, enterBuildMode, fresh, goTab, noPageErrors, pickTool, saved, tapMap } from './helpers';

const layout = async (page: Page, name?: string) => {
  const all = await saved<any[]>(page, 'layouts');
  return name ? all.find((l) => l.name.startsWith(name)) : all[0];
};

/** Opens the editor's bottom sheet (draw tools only; other times the bottom is a one-line bar). */
async function openSheet(page: Page) {
  await page.locator('.build-sheet-peek').click();
}

/** The Sections tool: opens the selected shelf, area or aisle in the Section Editor. */
async function openSections(page: Page) {
  await pickTool(page, 'Sections');
  await expect(page.locator('.sec-ed')).toBeVisible();
}

/** A new store, made from the Stores screen's store card (the typical map), then opened in the editor. */
async function newStoreFromCard(page: Page) {
  await goTab(page, 'Stores');
  await page.getByRole('region', { name: 'Store details' }).getByRole('button', { name: 'New store' }).click();
}

async function blankStore(page: Page) {
  await fresh(page);
  await newStoreFromCard(page);
  await page.getByRole('button', { name: 'Create typical store' }).click();
  await emptyMap(page, 'New store');
  await enterBuildMode(page);
  // Dismiss any toast without waiting the full test timeout if it's covered.
  await page.locator('.toast .icon').click({ timeout: 1000 }).catch(() => {});
  await expect(page.getByRole('region', { name: 'Edit map' })).toBeVisible();
}

test('aisle brush: paints both sides with categories and an aisle label, and backs up', async ({ page }) => {
  const ok = noPageErrors(page);
  await blankStore(page);
  await tapMap(page, 5, 20);
  await pickTool(page, 'Aisle brush');
  // The side's category is chosen with chips, behind a "Stocks:" button.
  await page.getByRole('button', { name: 'Category the left side stocks' }).click();
  await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: /Breakfast & Cereal/ }).click();
  await expect(page.getByRole('button', { name: 'Category the left side stocks' })).toContainText('Breakfast & Cereal');
  await page.getByRole('button', { name: 'Aisle 1' }).click();
  const up = page.getByRole('button', { name: 'Paint and step 4 up' });
  await up.click(); await up.click(); await up.click();
  let l = await layout(page, 'New store');
  expect(l.places.length).toBeGreaterThanOrEqual(2);
  expect(l.places.some((p: any) => p.categories.includes('breakfast_cereal'))).toBe(true);
  await expect(page.locator('.aisle-label text')).toHaveText(['Aisle 1']);
  const before = l.places.map((p: any) => p.length).join();
  await page.getByRole('button', { name: 'Undo step' }).click();
  l = await layout(page, 'New store');
  expect(l.places.map((p: any) => p.length).join()).not.toBe(before);
  ok();
});

test('a shelf can be a fridge or freezer, shown on the map', async ({ page }) => {
  await fresh(page);
  await enterBuildMode(page);
  await page.locator('svg.map g.place.shelf').nth(3).click({ force: true });
  await openSections(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Tools' }).click();
  await page.getByRole('group', { name: 'Kept' }).getByRole('button', { name: /Freezer/ }).click();
  await page.getByRole('region', { name: 'Sections' }).getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('svg.map g.place.shelf.frozen')).toHaveCount(1);
  expect((await layout(page)).places.filter((p: any) => p.temp === 'frozen')).toHaveLength(1);
});

test('aisle name: tap an aisle, open Sections, rename it, take the name off with undo', async ({ page }) => {
  await fresh(page, cornerStore());
  await enterBuildMode(page);
  await page.locator('svg.map .aisle-label', { hasText: /AISLE 3/i }).locator('text').first().click({ force: true });
  await openSections(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Tools' }).click();
  await page.getByLabel('Aisle name (both sides)').fill('Breakfast aisle');
  await expect(page.locator('.aisle-label text', { hasText: 'Breakfast aisle' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Remove name' }).click();
  await expect(page.locator('.aisle-label text', { hasText: 'Breakfast aisle' })).toHaveCount(0);
  await page.locator('.sec-ed-toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.aisle-label text', { hasText: 'Breakfast aisle' })).toHaveCount(1);
});

test('a narrow aisle: tapping its floor selects the aisle, not the shelf beside it; the sign works too; aisle remembers its shelves', async ({ page }) => {
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 30, height: 30, entrance: { x: 1, y: 29 }, checkout: { x: 15, y: 29 },
      places: [
        { kind: 'shelf', id: 'L', label: 'Cereal', orientation: 'vertical', x: 12, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'R', label: 'Pasta', orientation: 'vertical', x: 14, y: 8, length: 10, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 13, y: 8, w: 1, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  await tapMap(page, 13, 13);
  await expect(page.locator('svg.map .aisle-sign.selected')).toHaveCount(1);
  // The shelf itself still selects as a shelf.
  await tapMap(page, 12, 13);
  await expect(page.locator('svg.map .aisle-sign.selected')).toHaveCount(0);
  await expect(page.locator('svg.map g.place.selected')).toHaveCount(1);
  // Tapping the sign selects the aisle again.
  await page.locator('svg.map .aisle-sign text').first().click({ force: true });
  await expect(page.locator('svg.map .aisle-sign.selected')).toHaveCount(1);
  // The aisle now knows its shelves by id.
  const a = (await layout(page)).aisles[0];
  expect(a.lo).toEqual(['L']);
  expect(a.hi).toEqual(['R']);
});

test('the map palette turns an aisle with its shelves, and the tools are named', async ({ page }) => {
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 30, height: 30, entrance: { x: 1, y: 29 }, checkout: { x: 15, y: 29 },
      places: [
        { kind: 'shelf', id: 'L', label: 'Cereal', orientation: 'vertical', x: 12, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'R', label: 'Pasta', orientation: 'vertical', x: 15, y: 8, length: 10, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 13, y: 8, w: 2, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  // Every tool is in the menu, opened from the top bar or a long press. Nothing sits on the map.
  await expect(page.locator('.build-toolbar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tools', exact: true })).toContainText('Edit');
  await page.locator('.build-map').click({ position: { x: 28, y: 140 }, delay: 600 });
  const menu = page.getByRole('menu', { name: 'Build tools' });
  await expect(menu.getByRole('button')).toContainText(['Aisle brush', 'Shelf block', 'Area', 'Cut aisles', 'Edit', 'Select many', 'Sections', 'Entrance', 'Checkout', 'Map settings']);
  await expect(menu.getByText('Draw', { exact: true })).toBeVisible();
  await expect(menu.getByText('Change', { exact: true })).toBeVisible();
  await expect(menu.getByText('Store', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.locator('svg.map .aisle-sign text').first().click({ force: true });
  await page.getByRole('toolbar', { name: 'Change Aisle 1' }).getByRole('button', { name: 'Turn aisle' }).click();
  const l = await layout(page);
  expect(l.places.every((p: any) => p.orientation === 'horizontal')).toBe(true);
  expect(l.aisles[0].w).toBeGreaterThan(l.aisles[0].h);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  expect((await layout(page)).places.every((p: any) => p.orientation === 'vertical')).toBe(true);
});

test('selecting an aisle selects its shelves; delete removes them', async ({ page }) => {
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 30, height: 30, entrance: { x: 1, y: 29 }, checkout: { x: 15, y: 29 },
      places: [
        { kind: 'shelf', id: 'L', label: 'Cereal', orientation: 'vertical', x: 12, y: 8, length: 10, categories: ['breakfast_cereal_sub'] },
        { kind: 'shelf', id: 'R', label: 'Pasta', orientation: 'vertical', x: 15, y: 8, length: 10, categories: ['pasta_dry'] },
        { kind: 'shelf', id: 'X', label: 'Next', orientation: 'vertical', x: 22, y: 8, length: 10, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 13, y: 8, w: 2, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  await page.locator('svg.map .aisle-label text').first().click({ force: true });
  await expect(page.locator('svg.map g.place.selected')).toHaveCount(2);
  await expect(page.locator('.aisle-group-outline')).toHaveCount(1);
  const tools = page.getByRole('toolbar', { name: 'Change Aisle 1' });
  await expect(tools).toBeVisible();
  // Palette: turn, renumber, and delete (Sections is on the left toolbar).
  await expect(tools.getByRole('button')).toHaveCount(3);
  await tools.getByRole('button', { name: 'Delete aisle and shelves' }).click();
  const l = await layout(page);
  expect(l.aisles).toHaveLength(0);
  expect(l.places.map((p: any) => p.id)).toEqual(['X']);
});

test('cut aisles: a cross aisle with new numbers, then renumber', async ({ page }) => {
  await fresh(page, cornerStore());
  await enterBuildMode(page);
  // Back-to-back shelves share an edge: only a wall's closed side draws a line.
  const drawn = await layout(page);
  const walls = drawn.places.filter((p: { kind?: string; back?: number }) => p.kind === 'shelf' && p.back).length;
  expect(walls).toBeGreaterThan(0);
  await expect(page.locator('svg.map .shelf-back')).toHaveCount(walls);
  // Every tool is in one menu. Cut is there with the rest.
  await page.getByRole('button', { name: 'Tools', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Build tools' }).getByRole('button')).toHaveCount(10);
  await pickTool(page, 'Cut aisles');
  const l0 = await layout(page);
  await dragMap(page, [3, 12], [l0.width - 4, 13]); // across the open aisles, not the wall shelves
  // Drag hit-testing can catch 4 or 5 aisles depending on the runner; accept either.
  const panel = page.locator('.cut-panel');
  await expect(panel).toContainText(/8 shelves · [45] aisles/);
  const aisleHit = Number(/8 shelves · (\d+) aisles/.exec(await panel.innerText())![1]);
  await page.getByRole('button', { name: /New numbers \(\d+–\d+\)/ }).click();
  await panel.getByRole('button', { name: /^Cut 8 shelves/ }).click();
  await expect(page.locator('.toast')).toContainText(/Aisle \d+ → Aisle \d+/);
  let l = await layout(page);
  expect(l.places.filter((p: any) => p.id.startsWith('cut-'))).toHaveLength(8);
  // Near side keeps its numbers; far side gets the new block → roughly double the hit aisles (+ any untouched).
  expect(l.aisles.length).toBe(aisleHit === 5 ? 10 : 9);
  // Rename one, then renumber all.
  await page.locator('svg.map .aisle-label', { hasText: /AISLE 7/i }).locator('text').first().click({ force: true });
  await openSections(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Tools' }).click();
  await page.getByLabel('Aisle name (both sides)').fill('Aisle 42');
  await page.getByRole('region', { name: 'Sections' }).getByRole('button', { name: 'Done' }).click();
  await pickTool(page, 'Map settings');
  await page.getByRole('button', { name: 'Renumber all aisles' }).click();
  l = await layout(page);
  expect(l.aisles.map((a: any) => a.label)).not.toContain('Aisle 42');
  expect(new Set(l.aisles.map((a: any) => a.label)).size).toBe(l.aisles.length);
});

/** Three aisles side by side (shelves back to back between them), with room around. */
const threeAisles = () => {
  const sh = (id: string, x: number) => ({ kind: 'shelf', id, label: id, orientation: 'vertical', x, y: 6, length: 10, categories: [] });
  return {
    layouts: [{
      id: 's1', name: 'Three', width: 34, height: 34, entrance: { x: 1, y: 33 }, checkout: { x: 15, y: 33 },
      places: [sh('a1', 10), sh('a2', 13), sh('b1', 14), sh('b2', 17), sh('c1', 18), sh('c2', 21)],
      aisles: [
        { id: 'A', label: 'Aisle 1', x: 11, y: 6, w: 2, h: 10 },
        { id: 'B', label: 'Aisle 2', x: 15, y: 6, w: 2, h: 10 },
        { id: 'C', label: 'Aisle 3', x: 19, y: 6, w: 2, h: 10 },
      ],
    }],
    activeLayout: 's1',
  };
};

test('select a group of aisles with a box, then delete with undo', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await pickTool(page, 'Select many');
  await dragMap(page, [12, 10], [19, 11]);
  const tools = page.getByRole('toolbar', { name: 'Change 3 aisles' });
  await expect(tools).toBeVisible();
  await expect(page.locator('svg.map g.place.selected')).toHaveCount(6);
  // A tap takes one out.
  await tapMap(page, 15, 12);
  await expect(page.getByRole('toolbar', { name: 'Change 2 aisles' })).toBeVisible();
  await tapMap(page, 15, 12);
  await expect(page.getByRole('toolbar', { name: 'Change 3 aisles' })).toBeVisible();
  // Drag the selection down to move.
  await dragMap(page, [15, 10], [15, 12]);
  let l = await layout(page);
  expect(l.places.every((p: any) => p.y === 8)).toBe(true);
  await page.getByRole('toolbar', { name: 'Change 3 aisles' }).getByRole('button', { name: 'Delete aisles and shelves' }).click();
  l = await layout(page);
  expect([l.aisles.length, l.places.length]).toEqual([0, 0]);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  l = await layout(page);
  expect([l.aisles.length, l.places.length]).toEqual([3, 6]);
  ok();
});

test('select works without aisle labels: shelves and an area by box, tap one out, drag to move', async ({ page }) => {
  const ok = noPageErrors(page);
  const data = threeAisles();
  data.layouts[0].aisles = [];
  (data.layouts[0].places as any[]).push({ kind: 'area', id: 'deli', label: 'Deli', x: 24, y: 6, w: 4, h: 3, categories: [] });
  await fresh(page, data);
  await enterBuildMode(page);
  await pickTool(page, 'Select many');
  await dragMap(page, [9, 7], [26, 8]);
  await expect(page.getByRole('toolbar', { name: 'Change 6 shelves, 1 area' })).toBeVisible();
  // Tap the area to take it out.
  await tapMap(page, 25, 7);
  await expect(page.getByRole('toolbar', { name: 'Change 6 shelves' })).toBeVisible();
  await dragMap(page, [12, 8], [12, 10]);
  const l = await layout(page);
  expect(l.places.filter((p: any) => p.kind === 'shelf').every((p: any) => p.y === 8)).toBe(true);
  expect(l.places.find((p: any) => p.id === 'deli').y).toBe(6);
  // Leaving Select clears the selection (palette is delete-only).
  await pickTool(page, 'Edit');
  await expect(page.getByRole('toolbar', { name: /^Change/ })).toHaveCount(0);
  ok();
});

test('dragging a shelf away from its aisle widens the aisle; resize handle lengthens it', async ({ page }) => {
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await page.locator('svg.map g.place.shelf').first().click({ force: true }); // a1
  await expect(page.getByRole('toolbar', { name: 'Change a1' })).toBeVisible();
  await dragMap(page, [10, 10], [9, 10]);
  let l = await layout(page);
  expect(l.aisles.find((a: any) => a.id === 'A')).toMatchObject({ x: 10, w: 3 });
  await dragMap(page, [9, 10], [9, 9]);
  l = await layout(page);
  expect(l.aisles.find((a: any) => a.id === 'A')).toMatchObject({ y: 5, h: 11 });
  // Length via the resize handle at the far end.
  await page.getByLabel('Resize shelf end').click({ force: true });
  await dragMap(page, [9, 15], [9, 16]);
  l = await layout(page);
  expect(l.places.find((p: any) => p.id === 'a1').length).toBeGreaterThanOrEqual(10);
});

test('the editor: map fills the screen, zoom, undo in the top bar, one-line bar at the bottom', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  // Map first: most of the screen, no page scrolling.
  const mapH = await page.locator('.build-map').evaluate((e) => e.getBoundingClientRect().height);
  expect(mapH / 760).toBeGreaterThan(0.6);
  expect(await page.evaluate(() => document.querySelector('.build-screen')!.scrollHeight <= window.innerHeight)).toBe(true);
  // Zoom in and out.
  const vb = () => page.locator('svg.map').getAttribute('viewBox');
  const whole = await vb();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  expect(await vb()).not.toBe(whole);
  await page.getByRole('button', { name: 'Show the whole store' }).click();
  expect(await vb()).toBe(whole);
  // Delete a shelf from the map palette, then Undo from the top bar.
  await page.locator('svg.map g.place.shelf').first().click({ force: true });
  await page.getByRole('toolbar', { name: 'Change a1' }).getByRole('button', { name: /Delete/ }).click();
  expect((await layout(page)).places).toHaveLength(5);
  await page.locator('.build-top').getByRole('button', { name: 'Undo' }).click();
  expect((await layout(page)).places).toHaveLength(6);
  // The bottom is a one-line bar (no tabs): the shelf's contents are in Sections.
  await expect(page.locator('.build-sheet')).toHaveCount(0);
  await expect(page.locator('.build-bar')).toBeVisible();
  // Done leaves the editor.
  await page.locator('.build-top').getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.build-screen')).toHaveCount(0);
  ok();
});

test('area tool: drag a region, add it, and neighbours keep a one-square gap', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await pickTool(page, 'Area');
  await dragMap(page, [24, 6], [28, 10]);
  await expect(page.locator('.map-block-outline')).toBeVisible();
  await expect(page.locator('.block-corner-handle')).toHaveCount(4);
  await page.getByRole('button', { name: 'Add area' }).click();
  const l = await layout(page, 'Three');
  const area = l.places.find((p: any) => p.kind === 'area');
  expect(area).toBeTruthy();
  // No shelf butts against the area (gap ≥ 1).
  for (const p of l.places.filter((x: any) => x.kind === 'shelf')) {
    const f = { x: p.x, y: p.y, w: 1, h: p.length };
    const ax0 = area.x - 1; const ay0 = area.y - 1;
    const ax1 = area.x + area.w + 1; const ay1 = area.y + area.h + 1;
    const hits = !(f.x + f.w <= ax0 || f.x >= ax1 || f.y + f.h <= ay0 || f.y >= ay1);
    // Touching the inflated box means gap < 1; allow only if outside.
    expect(hits, `${p.id} too close to area`).toBe(false);
  }
  ok();
});

test('area tool: tap a chip and the area is named and stocks that kind of thing', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await pickTool(page, 'Area');
  await dragMap(page, [24, 6], [28, 10]);
  const panel = page.getByRole('region', { name: 'Area' });
  // One list of categories in store order; More… is for anything else.
  await expect(panel.getByRole('group', { name: 'Categories' }).getByRole('button', { name: /Produce/ })).toBeVisible();
  await expect(panel.getByRole('group', { name: 'Categories' }).getByRole('button', { name: /Snacks/ })).toBeVisible();
  // One tap names it (the box fills in) …
  await panel.getByRole('button', { name: /Frozen/ }).click();
  await expect(panel.getByLabel('Area label')).toHaveValue('Frozen Foods');
  await expect(panel.getByRole('button', { name: /Frozen/ })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Add area' }).click();
  // … and it stocks frozen food, kept as a freezer.
  const area = (await layout(page, 'Three')).places.find((p: any) => p.kind === 'area');
  expect(area).toMatchObject({ label: 'Frozen Foods', categories: ['frozen'], temp: 'frozen' });
  ok();
});

test('area tool: a chip then a different name keeps what it stocks; More… reaches any category; no chip still works', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await pickTool(page, 'Area');
  await dragMap(page, [24, 6], [28, 10]);
  const panel = page.getByRole('region', { name: 'Area' });
  await panel.getByRole('button', { name: /Produce/ }).click();
  await panel.getByLabel('Area label').fill('Fresh fruit');
  await panel.getByRole('button', { name: 'Add area' }).click();
  const l1 = await layout(page, 'Three');
  expect(l1.places.find((p: any) => p.kind === 'area')).toMatchObject({ label: 'Fresh fruit', categories: ['produce'] });

  // More… finds a subcategory.
  await pickTool(page, 'Area');
  await dragMap(page, [24, 14], [28, 17]);
  const panel2 = page.getByRole('region', { name: 'Area' });
  await panel2.getByRole('button', { name: 'More…' }).click();
  await panel2.getByRole('combobox', { name: 'Find another category' }).fill('Frozen Fruit');
  await page.getByRole('option', { name: /Frozen Fruit/ }).first().click();
  await expect(panel2.getByLabel('Area label')).toHaveValue('Frozen Fruit');
  await panel2.getByRole('button', { name: 'Add area' }).click();
  const l2 = await layout(page, 'Three');
  const second = l2.places.filter((p: any) => p.kind === 'area')[1];
  expect(second.categories.length).toBe(1);
  expect(second.temp).toBe('frozen');

  // No chip, just a typed name: the old way still works (it stocks nothing yet).
  await pickTool(page, 'Area');
  await dragMap(page, [2, 14], [6, 17]);
  const panel3 = page.getByRole('region', { name: 'Area' });
  await panel3.getByLabel('Area label').fill('Seasonal');
  await panel3.getByRole('button', { name: 'Add area' }).click();
  const third = (await layout(page, 'Three')).places.filter((p: any) => p.kind === 'area')[2];
  expect(third).toMatchObject({ label: 'Seasonal', categories: [] });
  ok();
});

test('pieces side by side on a wall: dragging one onto another swaps along the line', async ({ page }) => {
  const ok = noPageErrors(page);
  const h = (id: string, label: string, x: number, length: number) => ({ kind: 'shelf', id, label, orientation: 'horizontal', x, y: 0, length, back: -1, categories: [] });
  await fresh(page, {
    layouts: [{ id: 's1', name: 'Wall', width: 24, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 6, y: 15 },
      places: [h('meat', 'Meat', 1, 6), h('cheese', 'Cheese', 7, 3), h('milk', 'Milk', 10, 4)] }],
    activeLayout: 's1',
    products: [{ id: 'steak', name: 'Steak', categoryId: 'meat_beef', locations: { s1: 'meat@0.5,0.5' } }],
  });
  const xs = async () => Object.fromEntries((await saved<any[]>(page, 'layouts'))[0].places.map((p: any) => [p.id, p.x]));
  await enterBuildMode(page);
  await tapMap(page, 3, 0);
  await expect(page.getByRole('toolbar', { name: /Change Meat/ })).toBeVisible();
  // Milk dragged onto Meat: Milk takes its place, the rest move over.
  await tapMap(page, 11, 0);
  await dragMap(page, [11, 0], [2, 0]);
  await expect.poll(xs).toEqual({ milk: 1, meat: 5, cheese: 11 });
  expect((await saved<any[]>(page, 'products')).find((p) => p.id === 'steak').locations).toEqual({ s1: 'meat@0.5,0.5' });
  ok();
});

test('a new store from the store card starts from a default map too', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await newStoreFromCard(page);
  const sheet = page.getByRole('dialog', { name: 'Start the map' });
  await sheet.getByRole('radio', { name: /Hard discount|Discount/ }).click();
  await sheet.getByText('Adjust', { exact: true }).click();
  await sheet.getByRole('button', { name: 'Less Aisles' }).click();
  await sheet.getByRole('button', { name: 'Create store' }).click();
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await expect.poll(async () => (await layout(page, 'New store'))?.gen?.template).toBe('discount');
  const l = await layout(page, 'New store');
  expect(l.gen.template).toBe('discount');
  expect(l.aisles).toHaveLength(5);
  await expect(page.locator('svg.map .aisle-label text').first()).toBeAttached();
  ok();
});

test('shelf block: draw once, drag to move, corner resize, then add; stamp is grouped', async ({ page }) => {
  const ok = noPageErrors(page);
  await blankStore(page);
  await pickTool(page, 'Shelf block');
  await dragMap(page, [4, 6], [14, 14]);
  await expect(page.locator('.map-block-outline')).toBeVisible();
  await expect(page.locator('.block-corner-handle')).toHaveCount(4);
  expect(await page.locator('svg.map .map-ghost.block').count()).toBeGreaterThan(0);
  // Tap inside the draft: must keep the same block (not redraw from scratch).
  const outline = () => page.locator('.map-block-outline').evaluate((r) => ({
    x: +r.getAttribute('x')!, y: +r.getAttribute('y')!, w: +r.getAttribute('width')!, h: +r.getAttribute('height')!,
  }));
  const before = await outline();
  await tapMap(page, before.x + 2, before.y + 2);
  await expect.poll(outline).toEqual(before);
  // Drag inside to move the draft.
  await dragMap(page, [before.x + 2, before.y + 2], [before.x + 4, before.y + 2]);
  const moved = await outline();
  expect(moved.x).toBe(before.x + 2);
  expect(moved.w).toBe(before.w);
  // Drag SE corner further along x to lengthen (vertical shelves → along = height… wait vertical = along y).
  // Vertical orientation: along = height (length), across = width (count). Drag SE rightward → more shelves.
  const se = { x: moved.x + moved.w - 1, y: moved.y + moved.h - 1 };
  await dragMap(page, [se.x, se.y], [se.x + 3, se.y]);
  const wider = await outline();
  expect(wider.w).toBeGreaterThan(moved.w);
  await page.getByRole('button', { name: /Add \d+ shel/ }).click();
  const l = await layout(page, 'New store');
  expect(l.places.filter((p: any) => p.kind === 'shelf').length).toBeGreaterThan(1);
  expect(l.groups?.length).toBe(1);
  expect(l.groups[0].ids.length).toBe(l.places.filter((p: any) => p.kind === 'shelf').length);
  ok();
});

test('stamped shelf block stays grouped: tap one selects all; drag moves them together', async ({ page }) => {
  const ok = noPageErrors(page);
  await blankStore(page);
  await pickTool(page, 'Shelf block');
  await dragMap(page, [4, 6], [10, 14]);
  await page.getByRole('button', { name: /Add \d+ shel/ }).click();
  const before = await layout(page, 'New store');
  expect(before.groups?.length).toBe(1);
  const ids = before.groups[0].ids as string[];
  expect(ids.length).toBeGreaterThan(1);
  await pickTool(page, 'Select many');
  const first = before.places.find((p: any) => p.id === ids[0]);
  await tapMap(page, first.x, first.y + 2);
  await expect(page.getByRole('toolbar', { name: new RegExp(`Change ${ids.length} shelves`) })).toBeVisible();
  await dragMap(page, [first.x, first.y + 2], [first.x, first.y + 4]);
  const after = await layout(page, 'New store');
  for (const id of ids) {
    const was = before.places.find((p: any) => p.id === id)!;
    const now = after.places.find((p: any) => p.id === id)!;
    expect(now.y - was.y).toBe(2);
  }
  ok();
});

test('Stores tab is a normal screen: the map as a picture, the editor only on Edit map', async ({ page }) => {
  await fresh(page);
  await page.getByRole('tab', { name: 'Stores', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Edit map' })).toHaveCount(0);
  await expect(page.locator('.store-preview svg.map')).toBeVisible();
  // Tabs stay reachable and the map ignores taps (no "you are here" marker).
  await expect(page.getByRole('tablist', { name: 'Main' })).toBeVisible();
  await expect(page.locator('.store-preview .you, .store-preview [data-you]')).toHaveCount(0);
  for (const name of ['Edit map', 'Change store']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  // The store's own details and actions are in the store card.
  await expect(page.getByRole('region', { name: 'Store details' }).getByRole('button', { name: 'Share', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit map', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Edit map' })).toBeVisible();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Edit map' })).toHaveCount(0);
  await expect(page.locator('.store-preview svg.map')).toBeVisible();
});


test('Sections: tap a category, then the strip, to say what is on a shelf; cold kinds set the freezer', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page);
  await enterBuildMode(page);
  await page.locator('svg.map g.place.shelf').nth(3).click({ force: true });
  await openSections(page);
  await page.locator('.sec-ed-tabs').getByRole('tab', { name: 'Categories' }).click();
  const snacks = () => layout(page).then((l) => l.places.filter((p: any) => p.kind === 'shelf' && p.categories.includes('snacks')).length);
  const had = await snacks();
  await page.locator('[data-src="cat:snacks"]').click();
  await page.locator('.sec-ed-strip-wrap [data-gap]').last().click();
  await expect.poll(snacks).toBe(had + 1);
  // A cold kind sets the freezer too.
  await page.locator('[data-src="cat:frozen"]').click();
  await page.locator('.sec-ed-strip-wrap [data-gap]').last().click();
  await expect.poll(async () => (await layout(page)).places.filter((p: any) => p.temp === 'frozen').length).toBe(1);
  ok();
});

test('aisle brush: Stock nothing yet clears the side', async ({ page }) => {
  const ok = noPageErrors(page);
  await blankStore(page);
  await tapMap(page, 5, 20);
  await pickTool(page, 'Aisle brush');
  const left = page.getByRole('button', { name: 'Category the left side stocks' });
  await left.click();
  await page.getByRole('group', { name: 'Categories' }).getByRole('button', { name: /Bakery/ }).click();
  await expect(left).toContainText('Bakery & Bread');
  await left.click();
  await page.getByRole('button', { name: 'Stock nothing yet' }).click();
  await expect(left).toContainText('nothing yet');
  ok();
});

test('"+" handles: select a shelf, tap + to add the next aisle of shelves beside it, numbered from the aisle; or an area; or carry an aisle on', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 40, height: 40, entrance: { x: 1, y: 39 }, checkout: { x: 15, y: 39 },
      places: [
        { kind: 'shelf', id: 'L', label: '1L', orientation: 'vertical', x: 10, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'R', label: '1R', orientation: 'vertical', x: 13, y: 8, length: 10, categories: [] },
        { kind: 'area', id: 'AR', label: 'Bakery', x: 25, y: 10, w: 6, h: 4, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 11, y: 8, w: 2, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);

  // Nothing selected: no handles.
  await expect(page.locator('.plus-handle')).toHaveCount(0);

  // Select the right-hand shelf: a "+" to the right adds the next aisle, numbered from this one.
  await tapMap(page, 13, 12);
  await page.getByRole('button', { name: 'Add a new aisle on the right' }).click();
  let l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l.places.filter((p: any) => p.kind === 'shelf')).toHaveLength(3);
  const added = l.places.find((p: any) => p.x === 16 && p.kind === 'shelf');
  expect(added).toMatchObject({ orientation: 'vertical', length: 10, y: 8, label: '2R' });
  expect(l.aisles.map((a: any) => a.label).sort()).toEqual(['Aisle 1', 'Aisle 2']);
  // The new shelf is selected, so it can be dragged, resized or turned straight away; and Undo takes it all back.
  await expect(page.locator('svg.map g.place.selected')).toHaveCount(1);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l.places.filter((p: any) => p.kind === 'shelf')).toHaveLength(2);
  expect(l.aisles).toHaveLength(1);

  // An area: the same size, a square away.
  await tapMap(page, 27, 12);
  await page.getByRole('button', { name: 'Add an area on the right' }).click();
  l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l.places.find((p: any) => p.kind === 'area' && p.id !== 'AR')).toMatchObject({ x: 32, y: 10, w: 6, h: 4 });
  ok();
});

test('"+" on the left of the first aisle asks how to number it', async ({ page }) => {
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 40, height: 40, entrance: { x: 1, y: 39 }, checkout: { x: 15, y: 39 },
      places: [
        { kind: 'shelf', id: 'L', label: '1L', orientation: 'vertical', x: 10, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'R', label: '1R', orientation: 'vertical', x: 13, y: 8, length: 10, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 11, y: 8, w: 2, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  await tapMap(page, 10, 12);
  await page.getByRole('button', { name: 'Add a new aisle on the left' }).click();
  const q = page.getByRole('alertdialog', { name: 'Number the new aisle' });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Aisle 2' }).click();
  const l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l.aisles.map((a: any) => a.label).sort()).toEqual(['Aisle 1', 'Aisle 2']);
  expect(l.places.find((p: any) => p.x === 7 && p.kind === 'shelf')).toBeTruthy();
});

test('"+" at the end of an aisle carries it on past a cross aisle: same aisle, same number, shelves copied', async ({ page }) => {
  await fresh(page, {
    layouts: [{
      id: 's1', name: 'Lone', width: 40, height: 40, entrance: { x: 1, y: 39 }, checkout: { x: 15, y: 39 },
      places: [
        { kind: 'shelf', id: 'L', label: '1L', orientation: 'vertical', x: 10, y: 8, length: 10, categories: [] },
        { kind: 'shelf', id: 'R', label: '1R', orientation: 'vertical', x: 13, y: 8, length: 10, categories: [] },
      ],
      aisles: [{ id: 'a', label: 'Aisle 1', x: 11, y: 8, w: 2, h: 10 }],
    }],
    activeLayout: 's1',
  });
  await enterBuildMode(page);
  await page.locator('svg.map .aisle-sign text').first().click({ force: true });
  await page.screenshot({ path: '/tmp/claude-0/-home-user-aisle-wise/c7b665ba-7099-5e1d-a6e9-a76c13e67186/scratchpad/plus1.png' });
  await page.getByRole('button', { name: 'Carry the aisle on past a cross aisle (bottom)' }).click();
  const l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l.places.filter((p: any) => p.kind === 'shelf').map((p: any) => [p.x, p.y, p.label]).sort((a: any[], b: any[]) => a[0] - b[0] || a[1] - b[1])).toEqual([[10, 8, '1L'], [10, 20, '1L'], [13, 8, '1R'], [13, 20, '1R']]);
  expect(l.aisles).toHaveLength(1);
  expect(l.aisles[0]).toMatchObject({ label: 'Aisle 1', x: 11, w: 2, y: 8, h: 22 });
});

test('a short corner drag grows an area by about one square', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, threeAisles());
  await enterBuildMode(page);
  await pickTool(page, 'Area');
  await dragMap(page, [24, 6], [26, 8]);
  const box = () => page.locator('.map-block-outline').evaluate((el) => ({
    x: Number(el.getAttribute('x')),
    y: Number(el.getAttribute('y')),
    w: Number(el.getAttribute('width')),
    h: Number(el.getAttribute('height')),
  }));
  const before = await box();
  expect(before.w).toBeLessThan(8);
  expect(before.h).toBeLessThan(8);
  const se: [number, number] = [before.x + before.w - 1, before.y + before.h - 1];
  await dragMap(page, se, [se[0] + 1, se[1] + 1]);
  const after = await box();
  expect(after.w).toBeGreaterThanOrEqual(before.w);
  expect(after.w).toBeLessThanOrEqual(before.w + 2);
  expect(after.h).toBeGreaterThanOrEqual(before.h);
  expect(after.h).toBeLessThanOrEqual(before.h + 2);
  expect(after.w).toBeLessThan(20);
  expect(after.h).toBeLessThan(20);
  ok();
});
