import { expect, test } from '@playwright/test';
import { addItems, fresh, tick } from './helpers';

// The demo store, with "Where was it?" off, as in shopping.e2e.
test.beforeEach(async ({ page }) => {
  await fresh(page, { display: { noAskStores: ['demo'] } });
});

test('finish a trip early: what was not bought stays on the list, and it says so', async ({ page }) => {
  await addItems(page, 'milk, bread');
  await tick(page, 'Milk');
  await page.getByText(/In the cart \(1\)/).click();
  await expect(page.getByText('1 not bought yet stay on your list for next time.')).toBeVisible();
  await page.getByRole('button', { name: 'Finish trip now · clear cart' }).click();
  const items = await page.evaluate(() => (JSON.parse(localStorage.getItem('aw.items')!) as { name: string; done: boolean }[]).map((i) => `${i.name}:${i.done}`));
  expect(items).toEqual(['Bread:false']);
});

test('finished shopping: Finish trip comes first, map questions are an optional extra', async ({ page }) => {
  await addItems(page, 'milk');
  await tick(page, 'Milk');
  const card = page.locator('.trip-done-card');
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: 'Finish trip · clear cart' })).toBeVisible();
  await card.getByRole('button', { name: 'Finish trip · clear cart' }).click();
  await expect(card).toHaveCount(0);
});
