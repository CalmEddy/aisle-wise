import { expect, test, type Page } from '@playwright/test';
import { emptyMap, enterBuildMode, fresh, noPageErrors, saved } from './helpers';

const layouts = (page: Page) => saved<any[]>(page, 'layouts');
const ghosts = (page: Page) => page.locator('svg.map .map-ghost.next.tappable');

/** A store with an empty map (no guide), ready to draw on. */
async function blankStore(page: Page, name = 'Corner') {
  await fresh(page);
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  await page.getByLabel('New store name').fill(name);
  await page.getByRole('button', { name: 'Create typical store' }).click();
  await emptyMap(page, name);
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
