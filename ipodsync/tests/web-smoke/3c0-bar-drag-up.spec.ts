import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 3c0 (owner, 19 Dec): "…": a clear drag up puts the bar in the chip; a small brush, or a drag down, leaves it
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
async function playSomething(page: Page, nth = 0) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').nth(nth).click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}
async function dragUp(page: Page, dy: number, steps = 12) {
  // (a brush may count as a tap: on a slow machine Now Playing opened only after closeNp had looked, and the bar under it had no place to press; put away until the bar is there, 23 Dec)
  let b: { x: number; y: number; width: number; height: number } | null = null;
  await expect(async () => {
    if (await page.locator('.np').count()) await page.keyboard.press('Escape');
    b = await page.locator('.player .bar-text').boundingBox({ timeout: 1000 }); expect(b).not.toBeNull(); expect(await page.locator('.np').count()).toBe(0);
  }).toPass({ timeout: 15_000 });
  const x = b!.x + Math.min(40, b!.width / 2), y = b!.y + b!.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= steps; i++) { await page.mouse.move(x, y - (dy * i) / steps); await page.waitForTimeout(16); }
  await page.mouse.up();
}
for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`3c0: dragging the bar up puts it in the chip, a brush or a drag down does not (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await playSomething(page);
    const bar = page.locator('.player');
    const closeNp = async () => { if (await page.locator('.np').count()) { await page.keyboard.press('Escape'); await expect(page.locator('.np')).toHaveCount(0); } };
    await dragUp(page, 16);            // a brush (it may count as a tap and open Now Playing: that is fine, it is not the chip)
    await page.waitForTimeout(600);
    await expect(bar).not.toHaveClass(/docked/);
    await closeNp();
    await dragUp(page, -150);          // down: the page's scroll
    await page.waitForTimeout(600);
    await expect(bar).not.toHaveClass(/docked/);
    await closeNp();
    await dragUp(page, 100, 24);       // a slow drag of 100 px up and let go: not far enough, it springs back (owner, 20 Dec 3e0: "…")
    await page.waitForTimeout(600);
    await expect(bar).not.toHaveClass(/docked/);
    await closeNp();
    await dragUp(page, 160);           // a clear drag up
    await expect(bar).toHaveClass(/docked/);
    await expect(page.locator('.np')).toHaveCount(0);   // not Now Playing opened
  });
}
