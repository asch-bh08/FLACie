import { test, expect } from '@playwright/test';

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
    await page.locator('.np').getByRole('button', { name: 'Pause' }).first().click();   // the test songs last 3 s: a new one would swap the cover as it flies
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `test-results/morph-${name}-open.png` });
    // watched from inside the page: what plays as it closes, and how small the cover gets
    const seen = page.evaluate(() => new Promise<{ anim: string; w: number }>((res) => {
      let anim = '', least = 9999; const t0 = performance.now();
      const look = () => {
        const np = document.querySelector('.np.closing');
        if (np) { if (document.documentElement.classList.contains('np-into')) anim = 'fold'; const c = np.querySelector('.np-cover'); if (c) { const r = c.getBoundingClientRect(); if (r.height) least = Math.min(least, r.height); } }
        if (performance.now() - t0 > 1500) res({ anim, w: least }); else requestAnimationFrame(look);
      };
      look();
    }));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
    await page.screenshot({ path: `test-results/morph-${name}-mid.png` });
    const s = await seen;
    expect(s.anim).toBe('fold');
    expect(s.w).toBeLessThan(260);   // (from 461 on a PC, 303 on a phone: well on its way at the last frame this page drew)
    await expect(page.locator('.np.ls')).toHaveCount(0);
    // and the bar opens it again at the first press
    await bar.click();
    await expect(page.locator('.np.ls:not(.closing)')).toBeVisible();
  });
}
