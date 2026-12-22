import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 3f5: the player bar goes anywhere the pointer goes, turns into the song's chip on the way, and lands as the chip at the top; let go near home it is the bar again.
async function start(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1200);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
  await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await page.waitForTimeout(900);
}

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const)
  test(`the bar follows the pointer anywhere and becomes the chip (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await start(page);
    const text = (await page.locator('.player .bar-text').boundingBox())!, home = (await page.locator('.player').boundingBox())!;
    const x = text.x + 30, y = text.y + text.height / 2;
    const to = async (dx: number, dy: number, steps = 8) => { await page.mouse.move(x + dx, y + dy, { steps }); await page.waitForTimeout(60); };
    const ghost = page.locator('.bar-ghost');
    await page.mouse.move(x, y); await page.mouse.down();
    await to(0, -40, 4); await to(70, -300);
    // up and sideways in one pull: the chip is under the pointer, the bar itself is gone from sight
    const g = (await ghost.boundingBox())!;
    expect(x + 70).toBeGreaterThanOrEqual(g.x - 1); expect(x + 70).toBeLessThanOrEqual(g.x + g.width + 1);
    expect(Math.abs(g.y + g.height / 2 - (y - 300))).toBeLessThan(home.height);
    expect(await ghost.evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    expect(await page.locator('.player').evaluate((e) => getComputedStyle(e).opacity)).toBe('0');
    await page.screenshot({ path: `test-results/shots/bar-carried-${name}.png` });
    // half way it is between the two
    await to(20, -130); expect(await page.locator('.player').evaluate((e) => getComputedStyle(e).clipPath)).toContain('inset(');
    await page.screenshot({ path: `test-results/shots/bar-half-${name}.png` });
    // carried home again and let go: the bar, whole, in its own place
    await to(8, -10); await page.waitForTimeout(200); await page.mouse.up(); await page.waitForTimeout(700);
    await expect(page.locator('.player')).not.toHaveClass(/docked/); await expect(ghost).toHaveCount(0); await expect(page.locator('.np')).toHaveCount(0);
    const back = (await page.locator('.player').boundingBox())!;
    expect(Math.abs(back.x - home.x) + Math.abs(back.y - home.y)).toBeLessThanOrEqual(2);
    expect(await page.locator('.player').evaluate((e) => getComputedStyle(e).clipPath)).toBe('none');
    // let go far away: it lands as the real chip at the top
    await page.mouse.move(x, y); await page.mouse.down(); await to(0, -40, 4); await to(40, -260); await page.mouse.up();
    await expect(page.locator('.player')).toHaveClass(/docked/); await expect(page.locator('.top-chip')).toBeVisible(); await expect(ghost).toHaveCount(0);
  });
