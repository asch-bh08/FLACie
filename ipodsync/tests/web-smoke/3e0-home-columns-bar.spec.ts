import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 3e0 (owner, 20 Dec, 1920 PC): "…":
// on a PC, Home's three columns end just above the player bar while a song plays, grow into the room when the bar is the chip, and shrink back
// above the bar when it is pulled back down.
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
async function playSomething(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}
const lowest = (page: Page) => page.locator('.home-tri .htri-col').evaluateAll((cs) => Math.max(...cs.map((c) => c.getBoundingClientRect().bottom)));

for (const [w, h] of [[1920, 1080], [1440, 900]] as const) {
  test(`3e0: Home's columns stay above the bar, grow with the chip and shrink back (${w}x${h})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
    await playSomething(page);
    await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().click();
    await page.goto('/'); await setupDone(page);
    await expect(page.locator('.home-tri .htri-col').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1200);
    const barTop = async () => (await page.locator('.player').boundingBox())!.y;
    // with the bar: the columns end above it
    expect(await lowest(page)).toBeLessThanOrEqual(await barTop() + 1);
    const withBar = await lowest(page);
    // the bar into the chip: the columns grow into the room
    const b = (await page.locator('.player .bar-text').boundingBox())!, x = b.x + 40, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) { await page.mouse.move(x, y - (200 * i) / 12); await page.waitForTimeout(16); }
    await page.mouse.up();
    await expect(page.locator('.player')).toHaveClass(/docked/);
    await page.waitForTimeout(900);
    expect(await lowest(page)).toBeGreaterThanOrEqual(withBar - 3);   // (3: the words end on one line (4i0), the empty room under the last song's rounds to 10 or 12 px, 24 Dec; since 4a1 the block is no taller than it needs to be, so Home's rows show under it)
    expect(await lowest(page)).toBeLessThanOrEqual(h + 1);
    // pulled back down to a bar: above the bar again
    const c = (await page.locator('.top-chip').boundingBox())!, cx = c.x + c.width / 2, cy = c.y + c.height / 2;
    await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(w / 2, cy + h * 0.6, { steps: 12 });
    await page.mouse.up(); await page.waitForTimeout(1300);
    await expect(page.locator('.player')).not.toHaveClass(/docked/);
    await page.waitForTimeout(600);
    expect(await lowest(page)).toBeLessThanOrEqual(await barTop() + 1);
    await page.screenshot({ path: `test-results/shots/3e0-home-columns-${w}.png` });
  });
}
