import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Every list inside a page opens a bit at a time (owner, 14 Dec: "show more show even more show all , based on how long the list is"): Home's
// Up next shows three of its forty, then Show more (6), Show even more (12, 24), Show all 40.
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

test('Home\'s Up next opens three, then more, even more, all', async ({ page }) => {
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
  await expect(rows).toHaveCount(3);
  const more = page.locator('.htri-more');
  await expect(more).toHaveText('Show more');
  await more.click(); await expect(rows).toHaveCount(6);
  await expect(more).toHaveText('Show even more');
  await more.click(); await expect(rows).toHaveCount(12);
  for (let n = 12; n < total; ) { const next = n * 2 >= total - 2 ? total : n * 2; await more.click(); await expect(rows).toHaveCount(next); n = next; }
  await expect(rows).toHaveCount(total);
  await expect(more).toHaveCount(0);
});
