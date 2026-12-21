import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// The top bar with the song folded into its chip, on a 320 px phone with "reduce motion" on (owner, 21 Dec, 3l1: "…"):
// the page's title in the bar had no room beside the chip and wrapped one letter a line instead of rolling, 200-800 px tall, so Back, the chip
// and the account button stood down over the album's name and the playlist's songs. The bar stays one row: everything in it within its 56 px.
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

test('with reduce motion, the folded chip stays in the top bar on a 320 px album page', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn(page);
  await page.evaluate(() => { localStorage.setItem('flacie.barSwipeHint', '1'); });
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await page.setViewportSize({ width: 320, height: 420 }); await page.evaluate(() => scrollTo(0, 0));
  await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.top-chip')).toBeVisible();
  await page.waitForTimeout(1200);
  const bar = (await page.locator('.topbar').boundingBox())!;
  for (const sel of ['.top-chip', '.frame-back', '.top-account']) {
    const b = (await page.locator('.topbar ' + sel).first().boundingBox())!;
    expect(b.y, `${sel} top`).toBeGreaterThanOrEqual(bar.y - 1);
    expect(b.y + b.height, `${sel} bottom`).toBeLessThanOrEqual(bar.y + bar.height + 1);
  }
  const title = (await page.locator('.topbar .frame-title').boundingBox());
  if (title) expect(title.height, 'the title is one line').toBeLessThan(40);
});
