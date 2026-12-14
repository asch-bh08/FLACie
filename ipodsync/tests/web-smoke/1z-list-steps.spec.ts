import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Every list inside a page opens a bit at a time (owner, 14 Dec: "show more show even more show all , based on how long the list is"): Home's
// Up next shows five of its forty, then Show more (10), Show even more (20), Show all 40.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('Home\'s Up next opens five, then more, even more, all', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.tracks .track-main').nth(4).click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  const close = page.getByRole('button', { name: 'Close Now Playing' });
  if (await close.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) await close.click();
  await page.goto('/');
  await page.waitForTimeout(2500);
  const back = page.locator('.htri-back-now');
  if (await back.count()) await back.first().click().catch(() => {});
  const rows = page.locator('.htri-queue li.track');
  await expect(rows.first()).toBeVisible({ timeout: 10_000 });
  const total = Number((await page.locator('.htri-list-head').first().innerText()).replace(/\D+/g, ''));
  expect(total).toBeGreaterThan(20);
  await expect(rows).toHaveCount(5);
  const more = page.locator('.htri-more');
  await expect(more).toHaveText('Show more');
  await more.click(); await expect(rows).toHaveCount(10);
  await expect(more).toHaveText('Show even more');
  await more.click(); await expect(rows).toHaveCount(Math.min(20, total));
  if (total > 22) { await expect(more).toHaveText(`Show all ${total}`); await more.click(); }
  await expect(rows).toHaveCount(total);
  await expect(more).toHaveCount(0);
});
