import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Song rows have the heart and ⋯ only (owner, 21 Dec, 3l2: "mockup verison", the row "+" went as in the 3k4 mockups); adding to a playlist is
// in the row's ⋯ menu. The phone's rows are the same (RowPlusGoneTest).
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

test('an album\'s song rows have no + and their ⋯ adds to a playlist', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const row = page.locator('.tracks li.track').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.tracks .k-plus')).toHaveCount(0);
  await row.getByRole('button', { name: /^More for/ }).click();
  await expect(page.getByRole('menuitem', { name: /playlist/i }).first()).toBeVisible();
});
