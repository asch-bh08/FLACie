import { test, expect } from '@playwright/test';

// Item 4 (owner, 30 Nov: "is this admin only? don't make it that"; it took three clicks): every account can import, one tap away in the menu;
// the songs it has are added, and getting the ones it doesn't have stays with the accounts the server lets download.
test('a normal account opens Import from the menu and can paste a link', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('listener');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
  await page.locator('.rail').getByRole('link', { name: 'Import music' }).click();
  await expect(page.getByRole('heading', { name: 'Import music' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByPlaceholder(/playlist or song link/i)).toBeVisible();
  await expect(page.getByText(/turned off for your account/)).toBeVisible();
  // the server takes the link from this account (it refused with 403 before)
  const r = await page.request.post('/api/import/link', { data: { url: 'not a link' } });
  expect(r.status()).not.toBe(403);
});
