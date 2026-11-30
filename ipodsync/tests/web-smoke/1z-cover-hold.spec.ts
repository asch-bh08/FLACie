import { test, expect, Page } from '@playwright/test';

// Owner, 30 Nov: press and hold Now Playing's cover for 2x (the pitch kept), back to the speed it had on letting go; a click still plays / pauses.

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

async function openPlayer(page: Page) {
  // clicks only once the page is live: a click on the copy the server drew first goes nowhere when it is replaced
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
  await page.goto('/artist/Hires%20Lab');
  await ws; await page.waitForTimeout(600);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.waitForTimeout(700);
}

for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`holding the cover plays at 2x until let go, and a click still pauses (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page); await openPlayer(page);
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
    const cover = page.locator('.ls-cover');
    const b = (await cover.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect(cover).toHaveClass(/fast/, { timeout: 2000 });
    expect(await page.evaluate(() => (window as any).flacie.rate())).toBe(2);
    await page.mouse.up();
    await expect(cover).not.toHaveClass(/fast/);
    expect(await page.evaluate(() => (window as any).flacie.rate())).toBe(1);
    // letting go after a hold is not a click: still playing
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(true);
    // a plain click pauses
    await cover.click();
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing())).toBe(false);
  });
}
