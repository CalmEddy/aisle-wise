import { expect, test, type Page } from '@playwright/test';
import { fresh, goTab, noPageErrors, saved } from './helpers';

const corner = async (page: Page) => (await saved<any[]>(page, 'layouts')).find((l) => l.name === 'Corner');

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
