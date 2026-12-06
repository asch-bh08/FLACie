import { test, expect, Page } from '@playwright/test';

// The administrator's first run (owner, 30 Nov, item 39): on Home for an admin until Done, never for anyone else, and again at /setup.
async function signIn(page: Page, user: string) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(user);
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('an admin sees the setup guide on Home until Done, and again at /setup', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'dropped');   // (an admin account of its own, so Done here does not change the tester's Home for other specs)
  const guide = page.locator('.admin-guide');
  await expect(guide).toBeVisible({ timeout: 20_000 });
  await expect(guide.locator('.guide-steps li')).toHaveCount(5);
  await expect(page.locator('.odial')).toHaveCount(0);   // no circle selector while the guide is up (owner, 6 Dec)
  await page.screenshot({ path: 'C:/FLACie/docs/screens-b149/web-admin-guide.png' });
  await guide.getByRole('button', { name: 'Done' }).click();
  await expect(guide).toHaveCount(0);
  await page.goto('/setup');
  await expect(page.locator('.admin-guide')).toBeVisible({ timeout: 15_000 });
});

test('a normal account never sees it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, 'listener');
  await page.waitForTimeout(1500);
  await expect(page.locator('.admin-guide')).toHaveCount(0);
});
