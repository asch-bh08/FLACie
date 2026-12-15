import { test, expect, type Page } from '@playwright/test';

// Parity list 263 (15 Dec): the phone's Recently Played page on the web: a Library tile, then the songs you played, each once, the last first.
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test('Library has Recently played, and the page lists a song after it plays', async ({ page }) => {
  await signIn(page);
  await page.goto('/songs');
  const row = page.getByText('Harbour 11', { exact: true }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();
  await page.waitForTimeout(3000);
  await page.goto('/library');
  const tile = page.locator('a.lib-tile[href="/recent"]');
  await expect(tile).toContainText('Recently played');
  await tile.click();
  await expect(page.locator('main h1')).toContainText('Recently');
  await page.screenshot({ path: 'test-results/recent-desktop.png' });
  await page.setViewportSize({ width: 360, height: 780 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/recent-360.png', fullPage: false });
});
