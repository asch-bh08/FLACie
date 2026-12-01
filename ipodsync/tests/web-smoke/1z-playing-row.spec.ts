import { test, expect } from '@playwright/test';

// Item 23 (owner, 30 Nov): the playing song is obvious in a list: its row lit in the accent.
test('the playing song is lit in the list', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab'); await ws; await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').nth(1).click();
  await page.keyboard.press('Escape'); await page.waitForTimeout(800);
  const row = page.locator('.tracks .track.now');
  await expect(row).toHaveCount(1, { timeout: 10_000 });
  const bg = await row.evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
});
