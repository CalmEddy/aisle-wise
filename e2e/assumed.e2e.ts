import { expect, test } from '@playwright/test';

test('a place nobody said is marked ≈ and confirmed with one tap', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('aw.welcomed', '1'); });
  await page.reload();
  await page.getByRole('button', { name: 'Add your first item' }).click();
  await page.keyboard.type('milk');
  await page.keyboard.press('Enter');
  const row = page.locator('main li', { hasText: 'Milk' });
  const pill = row.getByRole('button', { name: /Confirm where Milk is/ });
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(row.getByRole('button', { name: /Confirm where Milk is/ })).toHaveCount(0);
  // It stays confirmed after a reload.
  await page.reload();
  await expect(page.locator('main li', { hasText: 'Milk' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Confirm where Milk is/ })).toHaveCount(0);
});
