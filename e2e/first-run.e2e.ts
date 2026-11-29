import { expect, test } from '@playwright/test';

test('a new store: name and map on one screen, tap the door, pick the picture, shop with a working map', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  await page.getByRole('button', { name: /Change store/ }).click();
  await page.getByRole('button', { name: 'Add a store' }).click();
  const sheet = page.getByRole('dialog', { name: 'Start the map' });
  await sheet.getByLabel('New store name').fill('Kroger Main St');
  // No "Mirror" checkbox any more, and the aisle count is tucked under Adjust.
  await expect(sheet.getByText('Mirror the map')).toHaveCount(0);
  await expect(sheet.locator('input[type=number]')).not.toBeVisible();
  await sheet.getByRole('button', { name: 'Create typical store' }).click();

  // 1. The door.
  await expect(page.getByText('Tap where the door is on the map')).toBeVisible();
  await page.locator('.map-ghost.tappable').nth(1).dispatchEvent('click');

  // 2. Which way round: two pictures, no text about left and right to picture.
  const which = page.getByRole('region', { name: 'Which way round is your store?' });
  await expect(which).toBeVisible();
  await which.getByRole('button', { name: 'Aisle 1 and Produce on the left' }).click();
  await expect(which).toHaveCount(0);

  // 3. Departments as chips on the walls of a little store: Done keeps them as drawn.
  const depts = page.getByRole('region', { name: 'Departments on the walls' });
  await expect(depts).toBeVisible();
  await expect(depts.getByRole('button', { name: 'Produce' })).toBeVisible();
  const readLayout = () => page.evaluate(() => (JSON.parse(localStorage.getItem('aw.layouts')!) as any[]).find((l) => l.name === 'Kroger Main St'));
  expect((await readLayout()).gen.setup).toBe('departments');
  await depts.getByRole('button', { name: 'Done' }).click();
  await expect(depts).toHaveCount(0);
  const kroger = await readLayout();
  expect(kroger.gen).toMatchObject({ aisleOne: 'far', produce: 'far', wallsOffered: true });
  expect(kroger.gen.wallOrder).toBeTruthy();
  expect(kroger.gen.setup).toBeUndefined();
  expect(kroger.gen.sure).toEqual(expect.arrayContaining(['aisleOne', 'produce']));
  // What the shopper confirmed is no longer drawn as a guess.
  expect(kroger.places.find((p: any) => p.id === 'g-dept-produce')?.guess).toBeUndefined();

  // 4. Everyday items already land on aisles, marked as assumed.
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await page.keyboard.type('cereal');
  await page.keyboard.press('Enter');
  const row = page.locator('main li', { hasText: 'Cereal' });
  await expect(row).toContainText(/\d+[LR]/);
  await expect(row.getByRole('button', { name: /Confirm where Cereal is/ })).toBeVisible();
});
