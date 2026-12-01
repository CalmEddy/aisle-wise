import { expect, test } from '@playwright/test';
import { fresh, goTab, noPageErrors, saved } from './helpers';

const two = () => ({
  layouts: [
    { id: 's1', name: 'Corner Market', width: 20, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 5, y: 15 }, places: [
      { kind: 'shelf', id: 'a', label: 'A', orientation: 'vertical', x: 5, y: 3, length: 8, categories: ['produce'] },
    ] },
    { id: 's2', name: 'Other Store', width: 20, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 5, y: 15 }, places: [] },
  ],
  activeLayout: 's1',
});

test('store card: name, address, notes and location are kept with the store', async ({ page, context }) => {
  const ok = noPageErrors(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 40.7128, longitude: -74.006 });
  await fresh(page, two());
  await goTab(page, 'Stores');
  const card = page.getByRole('region', { name: 'Store details' });
  await expect(card).toBeVisible();

  await card.getByLabel('Name').fill('Corner Market East');
  await card.getByLabel('Address').fill('12 Elm St, Springfield');
  await card.getByLabel('Notes').fill('Use the side door. Quiet before 9.');
  await card.getByLabel('Notes').blur();
  await expect(card).toContainText('Not saved');
  await card.getByRole('button', { name: 'Use my location' }).click();
  await expect(card).toContainText('Saved · 40.7128, -74.0060');

  const l = (await saved<any[]>(page, 'layouts'))[0];
  expect(l).toMatchObject({ name: 'Corner Market East', address: '12 Elm St, Springfield', notes: 'Use the side door. Quiet before 9.', geo: { lat: 40.7128, lon: -74.006 } });

  await card.getByRole('button', { name: 'Forget it' }).click();
  expect((await saved<any[]>(page, 'layouts'))[0].geo).toBeUndefined();

  // An emptied address or note is taken off, not kept as "".
  await card.getByLabel('Address').fill('');
  await card.getByLabel('Address').blur();
  await expect.poll(async () => (await saved<any[]>(page, 'layouts'))[0].address).toBeUndefined();
  ok();
});

test('store card: delete asks first, can be undone, and the last store can’t be deleted', async ({ page }) => {
  const ok = noPageErrors(page);
  await fresh(page, two());
  await goTab(page, 'Stores');
  const card = page.getByRole('region', { name: 'Store details' });
  await card.getByRole('button', { name: 'Delete…' }).click();
  await expect(card.getByRole('group', { name: 'Delete Corner Market?' })).toBeVisible();
  await card.getByRole('button', { name: 'Keep it' }).click();
  expect(await saved<any[]>(page, 'layouts')).toHaveLength(2);

  await card.getByRole('button', { name: 'Delete…' }).click();
  await card.getByRole('group', { name: 'Delete Corner Market?' }).getByRole('button', { name: 'Delete' }).click();
  await expect.poll(async () => (await saved<any[]>(page, 'layouts')).map((x) => x.name)).toEqual(['Other Store']);
  await expect(page.getByRole('region', { name: 'Store details' }).getByRole('button', { name: 'Delete…' })).toBeDisabled();
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await saved<any[]>(page, 'layouts')).length).toBe(2);
  ok();
});

test('store card: copy makes another store, and the address shows in the store picker', async ({ page }) => {
  await fresh(page, { ...two(), layouts: [{ ...two().layouts[0], address: '12 Elm St' }, two().layouts[1]] });
  await goTab(page, 'Stores');
  await page.getByRole('region', { name: 'Store details' }).getByRole('button', { name: 'Copy' }).click();
  await expect.poll(async () => (await saved<any[]>(page, 'layouts')).length).toBe(3);
  await page.getByRole('button', { name: 'Change store' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Stores' })).toContainText('12 Elm St');
});
