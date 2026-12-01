import { test, expect } from '@playwright/test';

// Item 30 (owner, 30 Nov): Retro's Back goes back to where Retro was opened from (Library here), not to Home.
test("Retro's Back returns to the page it was opened from", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/library'); await page.waitForTimeout(1500);
  await page.goto('/retro');
  await expect(page.getByTestId('ipod-exit')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('ipod-exit').click();
  await page.waitForURL(/\/library/, { timeout: 15_000 });
});
