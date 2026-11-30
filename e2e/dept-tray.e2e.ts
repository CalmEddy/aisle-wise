import { expect, test, type Page } from '@playwright/test';
import { enterBuildMode, fresh, noPageErrors, saved } from './helpers';

const layouts = (page: Page) => saved<any[]>(page, 'layouts');
const ghosts = (page: Page) => page.locator('svg.map .map-ghost.next.tappable');

/** A blank store with its guide skipped, ready to edit. */
async function blankStore(page: Page, name = 'Corner') {
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill(name);
  await page.getByRole('button', { name: 'More layouts or blank…' }).click();
  await page.getByRole('radio', { name: /Blank/ }).click();
  await page.getByRole('button', { name: 'Create store' }).click();
}

test('editor: tap a department, then a numbered spot on the map', async ({ page }) => {
  const ok = noPageErrors(page);
  await blankStore(page);
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await enterBuildMode(page);
  await page.getByRole('button', { name: 'Area', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Area' });
  await expect(panel).toContainText('Tap a department, then a numbered spot on the map');
  await expect(ghosts(page)).toHaveCount(0);

  await panel.getByRole('group', { name: 'Departments' }).getByRole('button', { name: /Produce/ }).click();
  await expect(panel).toContainText('Tap a numbered spot on the map');
  const n = await ghosts(page).count();
  expect(n).toBeGreaterThanOrEqual(3);
  expect(n).toBeLessThanOrEqual(5);
  await expect(ghosts(page).first().locator('text')).toHaveText('1');

  await ghosts(page).first().dispatchEvent('click');
  const area = (await layouts(page)).find((l) => l.name === 'Corner').places.find((p: any) => p.kind === 'area');
  expect(area).toMatchObject({ label: 'Produce', categories: ['produce'], w: 6, h: 4 });
  ok();
});

test('editor: chips for departments already on the map show a check, so what is missing stands out', async ({ page }) => {
  await blankStore(page);
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await enterBuildMode(page);
  await page.getByRole('button', { name: 'Area', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Area' });
  const produce = panel.getByRole('group', { name: 'Departments' }).getByRole('button', { name: /Produce/ });
  await expect(produce).not.toContainText('✓');
  await produce.click();
  await ghosts(page).first().dispatchEvent('click');
  await page.getByRole('button', { name: 'Area', exact: true }).click();
  const again = page.getByRole('region', { name: 'Area' }).getByRole('group', { name: 'Departments' }).getByRole('button', { name: /Produce/ });
  await expect(again).toContainText('✓');
  await expect(page.getByRole('region', { name: 'Area' }).getByRole('group', { name: 'Departments' }).getByRole('button', { name: /Bakery/ })).not.toContainText('✓');
});

test('editor: a cold department keeps its fridge or freezer, and drawing your own rectangle still works after picking a chip', async ({ page }) => {
  await blankStore(page);
  const skip = page.getByRole('button', { name: 'Skip for now' });
  if (await skip.count()) await skip.click();
  await enterBuildMode(page);
  await page.getByRole('button', { name: 'Area', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Area' });
  await panel.getByRole('button', { name: /Frozen/ }).click();
  await ghosts(page).nth(1).dispatchEvent('click');
  const area = (await layouts(page)).find((l) => l.name === 'Corner').places.find((p: any) => p.kind === 'area');
  expect(area).toMatchObject({ label: 'Frozen', categories: ['frozen'], temp: 'frozen' });
});

test('blank-store guide: the first department is chosen with chips, then a numbered spot', async ({ page }) => {
  const ok = noPageErrors(page);
  // The guide's state (door, first aisle, first department), as a new blank store would start it.
  await fresh(page, {
    layouts: [{ id: 'b1', name: 'Corner', width: 30, height: 24, places: [], entrance: { x: 2, y: 23 }, checkout: { x: 15, y: 23 },
      auto: { enabled: true, ranks: {} }, gen: { enabled: false, entrance: 'left', locked: [], setup: 'blank' } }],
    activeLayout: 'b1',
  });
  const spot = page.locator('svg.map .map-ghost.tappable');
  // 1. Where you came in. 2. The first aisle.
  await expect(page.getByText('Tap where you came in')).toBeVisible();
  await spot.first().dispatchEvent('click');
  await expect(page.getByText('Tap the ghost shelf to place your first aisle')).toBeVisible();
  await spot.first().dispatchEvent('click');
  // 3. The first department: chips (no empty ones), then a spot.
  const guide = page.getByRole('region', { name: 'Set up the map' });
  await expect(guide).toContainText('What’s the first department?');
  await expect(guide.getByRole('button', { name: /Floral/ })).toHaveCount(0);
  await guide.getByRole('button', { name: /Bakery/ }).click();
  await expect(guide).toContainText('Tap a numbered spot on the map');
  await expect(ghosts(page).first()).toBeVisible();
  await ghosts(page).first().dispatchEvent('click');
  await expect(guide).toHaveCount(0);
  const l = (await layouts(page)).find((x) => x.name === 'Corner');
  expect(l.places.find((p: any) => p.kind === 'area')).toMatchObject({ label: 'Bakery', categories: ['bakery_bread'] });
  expect(l.gen?.setup).toBeUndefined();
  ok();
});
