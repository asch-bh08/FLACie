import { test, expect, Page } from '@playwright/test';

// The circle selector on Home (owner, 30 Nov; docs/plan-home-orbits.md): hovering a cover shows it in the centre, a click on the ring only shows it,
// the centre's Play plays; the selectors fit the window.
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


for (const [name, w, h] of [['PC 1440x900', 1440, 900], ['laptop 1280x720', 1280, 720], ['phone 390x844', 390, 844]] as const) {
  test(`the circle selector: hover shows, a click only chooses, Play plays (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const orbit = page.locator('.orbit[aria-label="Quick picks"]');
    await expect(orbit).toBeVisible({ timeout: 30_000 });
    // (the selector in the middle of the window, clear of the sticky top bar)
    await orbit.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
    const items = orbit.locator('.orbit-item');
    expect(await items.count()).toBeGreaterThan(2);
    const title = orbit.locator('.orbit-title');
    const first = await title.textContent();
    // hover the third cover: the centre shows it
    await items.nth(2).hover();
    await expect(title).not.toHaveText(first!, { timeout: 5000 });
    const third = await title.textContent();
    // a click on the ring chooses, never plays
    const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
    await items.nth(2).click();
    await page.mouse.move(5, 5);
    await expect(title).toHaveText(third!);
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
    // the centre's Play plays it
    await orbit.locator('.orbit-play').click();
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
    await page.keyboard.press('Escape');
    // every cover of the ring inside the window's width (nothing cut off at the sides)
    const off = await page.locator('.orbit-item').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).length);
    if (w > 760) expect(off).toBe(0);
    await page.goto('/'); await page.waitForTimeout(2500);
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-orbit-${w}x${h}.png` });
  });
}
