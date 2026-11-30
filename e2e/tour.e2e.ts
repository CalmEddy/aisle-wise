import { expect, test } from '@playwright/test';
import { fresh, goTab, toggleListOptions } from './helpers';

const tourCard = (page: import('@playwright/test').Page) => page.getByRole('region', { name: 'Getting started', exact: true });
const clear = async (page: import('@playwright/test').Page) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
};
const selectedTab = (page: import('@playwright/test').Page) => page.getByRole('tab', { selected: true });

test('Make a shopping list: starts on the Lists tab, teaches the list tools, then goes shopping', async ({ page }) => {
  await clear(page);
  await page.getByRole('button', { name: 'Make a shopping list' }).click();
  await expect(selectedTab(page)).toHaveText('My lists');
  const tour = tourCard(page);
  await expect(tour).toContainText('Add three things you need');
  // The only add prompts are the tour's own chips (and the box itself).
  for (const n of ['Milk', 'Bread', 'Bananas']) await tour.getByRole('button', { name: `+ ${n}` }).click();

  // At three things it moves on by itself, to amounts.
  await expect(tour).toContainText('Say how many');
  await tour.getByRole('button', { name: /Try it/ }).click();
  const items = await page.evaluate(() => (JSON.parse(localStorage.getItem('aw.items')!) as { name: string; qty?: number; note?: string }[]));
  expect(items.find((i) => i.name === 'Apples')?.qty).toBe(2);
  expect(items.find((i) => i.name === 'Eggs')?.note).toBe('large');
  await tour.getByRole('button', { name: 'Next' }).click();

  await expect(tour).toContainText('Handy list tools');
  await tour.getByRole('button', { name: 'Start shopping' }).click();
  await expect(selectedTab(page)).toHaveText('Shop');
  await expect(tour).toContainText('Your list is in walking order');
  await tour.getByRole('button', { name: 'Next' }).click();
  await expect(tour).toContainText('At the store, tick things off');

  // Sharing tools stay out of the way until the basics are used.
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toHaveCount(0);
  await toggleListOptions(page);

  await page.getByRole('checkbox', { name: /Check off/ }).first().click();
  await expect(tour).toContainText('That’s the idea');
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Getting started checklist' })).toContainText('Add your own store');
});

test('every tour card has a Next, so nobody has to do the action or skip', async ({ page }) => {
  await clear(page);
  await page.getByRole('button', { name: 'Practice with the sample store' }).click();
  await expect(selectedTab(page)).toHaveText('Shop');
  const tour = tourCard(page);
  // One add prompt at a time: the other add buttons step aside while the tour's chips are showing.
  await expect(tour).toContainText('Add three things you need');
  await expect(page.getByRole('button', { name: 'Add your first item' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add an item' })).toHaveCount(0);
  await expect(tour.getByRole('button', { name: /Type my own/ })).toBeVisible();
  for (const expected of ['Your list is in walking order', 'At the store, tick things off', 'That’s the idea']) {
    await tour.getByRole('button', { name: /^(Next|Got it)$/ }).click();
    await expect(tour).toContainText(expected);
  }
  await tour.getByRole('button', { name: 'Got it' }).click();
  await expect(tour).toHaveCount(0);
});

test('Hide folds the checklist into one line, and Help (?) is on every tab', async ({ page }) => {
  await clear(page);
  await page.getByRole('button', { name: 'Practice with the sample store' }).click();
  await tourCard(page).getByRole('button', { name: 'Skip the tour' }).click();
  const list = page.getByRole('region', { name: 'Getting started checklist' });
  await list.getByRole('button', { name: 'Hide' }).click();
  const bar = page.getByRole('button', { name: /Getting started · \d to go/ });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(list).toBeVisible();
  await list.getByRole('button', { name: 'Hide' }).click();

  // Help is at the top of all four tabs.
  for (const tab of ['Shop', 'Lists', 'Items', 'Stores'] as const) {
    await goTab(page, tab);
    await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeVisible();
  }
  // And it brings the checklist back, or replays the tour.
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  const help = page.getByRole('dialog', { name: 'Help' });
  await expect(help).toContainText('Making a list');
  await help.getByRole('button', { name: 'Show the getting-started checklist' }).click();
  await goTab(page, 'Shop');
  await expect(list).toBeVisible();
});

test('typing in the add box: matching things first, "new item" last, no sort bar or banner in the way', async ({ page }) => {
  await fresh(page);
  await page.getByLabel('Item to add').fill('mil');
  const rows = page.locator('.suggestions .suggestion');
  await expect(rows.first()).toContainText('Milk');
  await expect(rows.last()).toContainText('Add “mil”');
  await expect(page.locator('.add-tools')).toHaveCount(0);
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('skipping the tour leaves the checklist', async ({ page }) => {
  await clear(page);
  await page.getByRole('button', { name: 'Practice with the sample store' }).click();
  await tourCard(page).getByRole('button', { name: 'Skip the tour' }).click();
  await expect(page.getByRole('region', { name: 'Getting started checklist' })).toBeVisible();
});

test('people who were here before never see the tour or the checklist, keep their sharing tools, and can still ask for Help', async ({ page }) => {
  await fresh(page, { items: [{ id: 'a', name: 'Milk', done: false }] });
  await expect(tourCard(page)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Getting started checklist' })).toHaveCount(0);
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toBeVisible();
  await toggleListOptions(page);
  // Replaying the tour from Help doesn't take their sharing tools away.
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: 'Tour: making a list' }).click();
  await expect(selectedTab(page)).toHaveText('My lists');
  await goTab(page, 'Shop');
  await toggleListOptions(page);
  await expect(page.getByRole('button', { name: 'Share this list' })).toBeVisible();
});

test('on the Lists tab, something already on the list offers +1 in the add box', async ({ page }) => {
  await fresh(page, { items: [{ id: 'a', name: 'Milk', done: false }] });
  await goTab(page, 'Lists');
  await page.getByLabel('Item to add').fill('milk');
  await page.getByRole('button', { name: 'Add one more Milk' }).click();
  const qty = await page.evaluate(() => (JSON.parse(localStorage.getItem('aw.items')!) as { name: string; qty?: number }[]).find((i) => i.name === 'Milk')?.qty);
  expect(qty).toBe(2);
});
