import { expect, test } from '@playwright/test';
import { fresh, toggleListOptions } from './helpers';

test('the tour: add three things, see them sorted, tick one off, then the checklist stays', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Make a shopping list' }).click();

  const tour = page.getByRole('region', { name: 'Getting started', exact: true });
  await expect(tour).toContainText('Add three things you need');
  for (const n of ['Milk', 'Bread', 'Bananas']) await tour.getByRole('button', { name: `+ ${n}` }).click();

  // At three things it moves on by itself.
  await expect(tour).toContainText('Your list is in walking order');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('Tick things off as you shop');

  // Sharing tools stay out of the way until the basics are used.
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toHaveCount(0);
  await toggleListOptions(page);

  await page.getByRole('checkbox', { name: /Check off/ }).first().click();
  await expect(tour).toContainText('That’s the idea');
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);

  // The checklist is left, with what's still to do.
  const list = page.getByRole('region', { name: 'Getting started checklist' });
  await expect(list).toContainText('Add your own store');
  await expect(list.getByText('Add three things you need')).toBeVisible();
  await list.getByRole('button', { name: 'Hide' }).click();
  await expect(list).toHaveCount(0);

  // Hiding it brings the sharing tools back.
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toBeVisible();
});

test('skipping the tour leaves the checklist', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: 'Practice with the sample store' }).click();
  await page.getByRole('region', { name: 'Getting started', exact: true }).getByRole('button', { name: 'Skip the tour' }).click();
  await expect(page.getByRole('region', { name: 'Getting started checklist' })).toBeVisible();
});

test('people who were here before never see the tour or the checklist, and keep their sharing tools', async ({ page }) => {
  await fresh(page, { items: [{ id: 'a', name: 'Milk', done: false }] });
  await expect(page.getByRole('region', { name: 'Getting started', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Getting started checklist' })).toHaveCount(0);
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toBeVisible();
});
