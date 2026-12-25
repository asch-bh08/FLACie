import { test, expect, Page } from '@playwright/test';

/** The fold as it starts, set to its end by hand and measured there: on a busy PC no frame need be drawn in its 360 ms, and a test that looked frame by frame saw nothing (23 Dec). */
const catchFold = (page: Page) => page.evaluate(() => {
  const own = Element.prototype.animate; (window as any).fold = null;
  window.requestAnimationFrame = (f) => window.setTimeout(() => f(performance.now()), 0);   // (the fold starts a frame after the press: here at once, drawn or not)
  Element.prototype.animate = function (...a) {
    const x = own.apply(this, a);
    if (this.matches('.np') && document.documentElement.classList.contains('np-into')) {
      x.pause(); x.currentTime = 359;
      const r = this.getBoundingClientRect(), c = [...this.querySelectorAll('.np-cover')].map((e) => e.getBoundingClientRect().height).filter((v) => v > 0);
      (window as any).fold = { y: r.top + r.height / 2, h: r.height, cover: Math.min(...c) };
    }
    return x;
  };
});
const fold = async (page: Page) => { await expect.poll(() => page.evaluate(() => (window as any).fold), { message: 'the player folds as it closes' }).not.toBeNull(); return page.evaluate(() => (window as any).fold as { y: number; h: number; cover: number }); };

// Now Playing folds back into the bar as it closes, the opening backwards (owner, 16 Dec, pick C: Morph)
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`Now Playing closes into the bar (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.locator('.track-main').first().click();
    const bar = page.locator('.player [aria-label="Open Now Playing"]').first();
    await bar.click();
    await expect(page.locator('.np.ls')).toBeVisible();
    await page.locator('.np .ls-transport').getByRole('button', { name: 'Pause' }).click();   // the test songs last 3 s: a new one would swap the cover as it flies
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `test-results/morph-${name}-open.png` });
    await catchFold(page);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    await page.screenshot({ path: `test-results/morph-${name}-mid.png` });
    expect((await fold(page)).cover).toBeLessThan(160);   // (from 461 on a PC, 303 on a phone)
    await expect(page.locator('.np.ls')).toHaveCount(0);
    // and the bar opens it again at the first press
    await bar.click();
    await expect(page.locator('.np.ls:not(.closing)')).toBeVisible();
  });
}

// with the bar tucked away at the top, the song's chip there is where Now Playing goes back to
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`Now Playing closes into the chip at the top (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.locator('.track-main').first().click();
    await expect(page.locator('.player .bar-tuck-key')).toHaveCount(1);
    await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter');
    const chip = page.locator('.top-chip');
    await expect(chip).toBeVisible(); await page.waitForTimeout(900);
    const c = (await chip.boundingBox())!;
    await chip.click();
    await expect(page.locator('.np.ls')).toBeVisible(); await page.waitForTimeout(1300);
    await catchFold(page);
    await page.locator('.np [aria-label="Close Now Playing"]').first().evaluate((e) => (e as HTMLElement).click());
    const end = await fold(page);
    expect(end.h).toBeLessThan(h / 3);
    expect(Math.abs(end.y - c.y - c.height / 2)).toBeLessThan(h / 5);
  });
}
