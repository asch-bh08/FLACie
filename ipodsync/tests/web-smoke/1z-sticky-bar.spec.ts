import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// Owner, 13 Dec (queue 1a7, 0z): "…". Once an album's (or playlist's, or artist's) own Play has scrolled away, a small cover
// and a round Play come into the top bar beside the title, as the phone app's full pages do; that Play starts the songs like the big one.
for (const size of [{ name: 'phone', width: 390, height: 640 }, { name: 'pc', width: 1440, height: 700 }]) {
  test(`${size.name}: the top bar's Play comes in once an artist's Play has scrolled away`, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/artist/Hires%20Lab');
    // (an album's, a playlist's and a made list's own header folds into the bar instead: 4x6, its own spec)
    const big = page.locator('.detail-head .pb-play');
    const bar = page.locator('.topbar .pc-bar-play');
    await expect(big).toBeVisible({ timeout: 20_000 });
    await expect(bar).toBeHidden();
    // (an artist's page is short here: made longer, so its Play can scroll away)
    await page.waitForTimeout(800); await page.evaluate(() => { const st = document.createElement('style'); st.textContent = 'main { padding-bottom: 1500px !important; }'; document.head.append(st); });
    // scroll until the big Play is under the top bar
    for (let i = 0; i < 12 && await big.evaluate((e) => e.getBoundingClientRect().top > 40); i++) { await page.mouse.move(size.width / 2, size.height / 2); await page.mouse.wheel(0, 400); await page.waitForTimeout(150); }
    await expect(bar).toBeVisible({ timeout: 3000 });
    // and back up: it goes again
    await page.mouse.wheel(0, -20000);
    await expect(bar).toBeHidden({ timeout: 3000 });
    for (let i = 0; i < 12 && await big.evaluate((e) => e.getBoundingClientRect().top > 40); i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(150); }
    await bar.click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible({ timeout: 15_000 });
  });
}
