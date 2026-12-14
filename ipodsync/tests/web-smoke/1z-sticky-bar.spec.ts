import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// Owner, 13 Dec (queue 1a7, 0z): "C Big cover, sticky header". Once an album's (or playlist's, or artist's) own Play has scrolled away, a small cover
// and a round Play come into the top bar beside the title, as the phone app's full pages do; that Play starts the album like the big one.
for (const size of [{ name: 'phone', width: 390, height: 844 }, { name: 'pc', width: 1440, height: 700 }]) {
  test(`${size.name}: the top bar's Play comes in once the album's Play has scrolled away`, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    const big = page.locator('.detail-head .detail-play');
    const bar = page.locator('.topbar .pc-bar-play');
    await expect(big).toBeVisible({ timeout: 20_000 });
    await expect(bar).toBeHidden();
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
