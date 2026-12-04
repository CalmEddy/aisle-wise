import { expect, test } from '@playwright/test';
import { fresh } from './helpers';

test('a place nobody said is marked ≈ and confirmed with one tap', async ({ page }) => {
  // A shelf the map only assumes (not confirmed) stocks dairy: milk is shown there, marked ≈.
  await fresh(page, {
    layouts: [{ id: 's1', name: 'Guessed', width: 20, height: 16, entrance: { x: 1, y: 15 }, checkout: { x: 5, y: 15 },
      places: [{ kind: 'shelf', id: 'a', label: 'Shelf A', orientation: 'vertical', x: 5, y: 2, length: 8, categories: ['dairy_eggs'], guess: true }] }],
    activeLayout: 's1',
  });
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
