import { test, expect, type Page } from '@playwright/test';

// Live radio from outside the page (25 Dec, 1d0, 1g9): Next in the browser's own media controls (lock screen, headset, the notification) goes to the next station,
// and a station that is kept stands first in Home's Radio row. The phone's half is radio-places-android.mjs.
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

for (const [w, h] of [[1440, 900], [390, 844]] as const)
  test(`Next in the media controls changes the station, and a kept one leads Home's Radio row (${w}x${h})`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: w, height: h });
    await page.addInitScript(() => {
      const set = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession), kept: any = (window as any).__media = {};
      navigator.mediaSession.setActionHandler = (a: any, f: any) => { kept[a] = f; set(a, f); };
    });
    await signIn(page); await page.goto('/radio');
    const live = page.getByRole('list', { name: 'DAB stations' }); await expect(live).toBeVisible({ timeout: 20_000 });
    await live.getByRole('button', { name: 'Play Lab FM London' }).click();
    const now = () => page.evaluate(() => { const m = navigator.mediaSession.metadata; return `${m?.title} ${m?.artist} ${m?.album}`; });
    await expect.poll(now, { timeout: 20_000 }).toContain('Lab FM London');
    await page.evaluate(() => (window as any).__media.nexttrack());
    await expect.poll(now, { timeout: 20_000 }).not.toContain('Lab FM London'); await expect.poll(now).toMatch(/Lab .+/);
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 20_000 }).toBe(true);
    // back to the first one, which is kept
    await page.evaluate(() => (window as any).__media.previoustrack()); await expect.poll(now, { timeout: 20_000 }).toContain('Lab FM London');
    const heart = page.locator('.live-heart > button').filter({ visible: true }).first();
    if (!await heart.isVisible()) await page.getByRole('button', { name: 'Open Now Playing' }).click();
    await expect(heart).toBeVisible({ timeout: 15_000 }); await heart.click();
    const menu = page.getByRole('menu', { name: 'Like' }), add = menu.getByRole('menuitem', { name: /Add to your stations/ }); await expect(menu.getByRole('menuitem').first()).toBeVisible();
    if (await add.isVisible()) { await add.click(); await expect(heart).toHaveClass(/(^|\s)on(\s|$)/); await page.waitForTimeout(1500); }   // the test server may keep it from the run before
    await page.goto('/');
    await expect(page.getByRole('group', { name: 'Radio stations' }).locator('> *').first()).toContainText('Lab FM London', { timeout: 20_000 });
  });
