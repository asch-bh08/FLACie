import { test, expect } from '@playwright/test';

// owner, 15 Dec (queue 1p6): "whjy does that open there an it iopens jacnklty": a song's menu opens by the ⋯ that opened it, not in the middle of
// the page, and its rows are all in within a moment
// (named 1w- to run before 2-login, which locks this address out of signing in)
test('a song menu opens by its button, on screen and filled', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/songs'); await page.waitForTimeout(1500);
  const more = page.getByRole('button', { name: /^More for / }).first();
  await expect(more).toBeVisible({ timeout: 20_000 });
  await more.click();
  const menu = page.locator('.menu.nps').first();
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400);
  const b = (await more.boundingBox())!, m = (await menu.boundingBox())!;
  // beside the button: its right edge near the button's, its top just under (or its bottom just over) it
  expect(Math.abs(m.x + m.width - (b.x + b.width))).toBeLessThan(40);
  expect(Math.min(Math.abs(m.y - (b.y + b.height)), Math.abs(m.y + m.height - b.y))).toBeLessThan(40);
  expect(m.y).toBeGreaterThanOrEqual(0); expect(m.y + m.height).toBeLessThanOrEqual(1080);
  // every row shown by now (none still waiting to come in)
  const hidden = await menu.evaluate(el => [...el.children].filter(c => parseFloat(getComputedStyle(c).opacity) < .99).length);
  expect(hidden).toBe(0);
  await page.screenshot({ path: 'test-results/menu-place-1920.png' });
});
