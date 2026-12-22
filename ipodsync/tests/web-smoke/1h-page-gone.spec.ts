import { test, expect, Page } from '@playwright/test';

// A page that is reloaded or left is let go of at once (3v2). The browser no longer runs the "unload" Blazor said goodbye on, so each one was held for half an
// hour: its memory, and its place as the player that a Jam and other devices drive.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
}
const held = async (page: Page) => (await (await page.request.get('/api/admin/load')).json()).pagesHeld as number;

test('five reloads leave one page on the server, not six', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  await expect(page.locator('.app')).toBeVisible();
  await page.waitForTimeout(1500);
  const before = await held(page);
  for (let i = 0; i < 5; i++) { await page.reload(); await page.waitForLoadState('load'); await page.waitForTimeout(1200); }
  await expect.poll(() => held(page), { timeout: 10_000 }).toBeLessThanOrEqual(before);
});
