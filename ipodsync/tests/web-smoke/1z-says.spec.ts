import { test, expect, Page } from '@playwright/test';

// 22 Dec (3s5): a short message is said by Now Playing's chip or the bar's second line; the pop-up only shows when neither is in sight, or when it has a button
async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/songs');
}
const heart = (page: Page) => page.locator('.track').first().locator('button[aria-label$="liked songs"]');
for (const [w, h] of [[360, 780], [1440, 900]] as const)
  test(`the bar, then the chip, says a short message and goes back, at ${w}x${h}`, async ({ page }) => {
    await open(page, w, h);
    // nothing playing: the pop-up, as before
    await heart(page).click(); await expect(page.locator('.toast')).toBeVisible(); await expect(page.locator('.toast')).not.toHaveAttribute('data-quiet', '');
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 5_000 });
    await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator('.player .bar-text')).toBeVisible();
    await heart(page).click();
    const line = page.locator('.player .bar-text .says'); await expect(line).toContainText('liked songs'); await expect(page.locator('.toast')).toHaveAttribute('data-quiet', '');
    // all of it can be read, inside the bar
    const fits = await line.evaluate((e) => { const r = e.getBoundingClientRect(), b = e.closest('.player')!.getBoundingClientRect(), t = e.lastElementChild!; return { cut: t.scrollWidth - t.clientWidth, top: r.top - b.top, bottom: b.bottom - r.bottom }; });
    expect(fits.cut).toBeLessThanOrEqual(1); expect(fits.top).toBeGreaterThanOrEqual(0); expect(fits.bottom).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/says-bar-${w}.png` });
    await expect(line).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.player .bar-text small').first()).toBeVisible();
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible(); await page.waitForTimeout(900);
    await page.locator('.np button[aria-label$="liked songs"]:visible').first().click();
    const chip = page.locator('.ls-chips .ls-chip.says'); await expect(chip).toContainText('liked songs'); await expect(page.locator('.toast')).toHaveAttribute('data-quiet', '');
    // the whole message, in the app's own letters, clear of the heart beside it
    const c = await chip.evaluate((e) => { const t = e.lastElementChild!, r = e.getBoundingClientRect(), x = t.getBoundingClientRect(); return { cut: t.scrollWidth - t.clientWidth, over: x.right - r.right, caps: getComputedStyle(e).textTransform }; });
    expect(c.cut).toBeLessThanOrEqual(1); expect(c.over).toBeLessThanOrEqual(0); expect(c.caps).toBe('none');
    await page.screenshot({ path: `test-results/shots/says-chip-${w}.png` });
    await expect(chip).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible();
  });
