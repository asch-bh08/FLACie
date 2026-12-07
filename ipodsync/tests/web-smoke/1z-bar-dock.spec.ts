import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The player bar's ✕ (owner, 7 Dec: the bar "is in the way a lot"): it folds the bar into the song's cover in the tab bar; a tap on the cover opens
// Now Playing; the next song picked brings the bar back. The More panel's "Player as a cover" keeps the cover always, across a reload.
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

for (const [name, w, h] of [['phone', 390, 844], ['PC', 1440, 900]] as const) {
  test(`the bar's ✕ makes it a cover, and back (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.evaluate(() => localStorage.removeItem('flacie.dock'));
    await playSomething(page);
    await page.locator('.bar-tuck').click();
    await expect(page.locator('.player')).toHaveClass(/docked/);
    const cover = page.locator('.dock-cover');
    await expect(cover).toBeVisible();
    // in the window, clear of the tabs' words
    const b = (await cover.boundingBox())!;
    expect(b.x >= 0 && b.x + b.width <= w && b.y + b.height <= h).toBe(true);
    await cover.click();
    await expect(page.locator('.np')).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    // another song picked: the bar is back
    await playSomething(page, 2);
    await expect(page.locator('.player')).not.toHaveClass(/docked/, { timeout: 5000 });
    await expect(page.locator('.dock-cover')).toHaveCount(0);
  });
}

test('More: "Player as a cover" keeps the cover, after a reload too', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await playSomething(page);
  await page.locator('.avatar-btn').click();
  const sw = page.getByRole('menuitemcheckbox', { name: /Player as a cover/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.dock-cover')).toBeVisible();
  await page.reload(); await page.waitForTimeout(2500);
  await expect(page.locator('.player')).toHaveClass(/docked/, { timeout: 10_000 });
  // and off again: the bar
  await page.locator('.avatar-btn').click();
  await page.getByRole('menuitemcheckbox', { name: /Player as a cover/ }).click();
  await expect(page.locator('.player')).not.toHaveClass(/docked/);
  await page.evaluate(() => localStorage.removeItem('flacie.dock'));
});
