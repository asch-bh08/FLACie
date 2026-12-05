import { test, expect, Page } from '@playwright/test';

// The circle selector as the owner drew it (1 Dec): on a PC Quick picks and Your playlists half each, one display between them showing what is
// pointed at or clicked; a click on a ring only chooses, the display's Play plays; no ring cover behind the display. On a phone two half circles
// on opposite edges, each with its own display; a swipe up or down turns one and picks the cover nearest its display, and never plays.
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

for (const [name, w, h] of [['PC 1440x900', 1440, 900], ['laptop 1280x720', 1280, 720]] as const) {
  test(`the circle selector on a ${name}: hover leaves the display alone, a click only chooses, Play plays`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    const ring = page.getByRole('region', { name: 'Quick picks', exact: true });
    await expect(ring).toBeVisible({ timeout: 30_000 });
    await ring.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(500);
    const items = ring.locator('.opair-item');
    expect(await items.count()).toBeGreaterThan(2);
    const display = page.locator('.opair-display.pc');
    const title = display.locator('.opair-title');
    // owner, 4 Dec: "the middle doesn't change on hover" (no hover snapping): only a click chooses
    const first = await title.textContent();
    await items.nth(2).hover();
    await page.waitForTimeout(600);
    await expect(title).toHaveText(first!);
    const third = (await items.nth(2).getAttribute('aria-label'))!.split(',')[0];
    const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
    await items.nth(2).click();
    await page.mouse.move(5, 5);
    await expect(title).toHaveText(third, { timeout: 5000 });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
    // no ring cover hidden behind the display, none cut off at the window's sides
    const hidden = await page.evaluate(() => {
      const d = document.querySelector('.opair-display.pc')!.getBoundingClientRect();
      return [...document.querySelectorAll('.opair-item')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || (r.right > d.left + 8 && r.left < d.right - 8 && r.bottom > d.top + 8 && r.top < d.bottom - 8));
      }).length;
    });
    expect(hidden).toBe(0);
    await display.locator('.orbit-play').click();
    await expect.poll(() => page.evaluate(() => (window as any).flacie.playing()), { timeout: 15_000 }).toBe(true);
  });
}

test('the selector on a phone is the infinity (mockup 23): a tap only picks, the display shows it, a playlist is a rounded square, all on screen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const pair = page.locator('.home-hero > .opair.inf');
  await expect(pair).toBeVisible({ timeout: 30_000 });
  await pair.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
  // no half circles: one display where the rings meet
  await expect(pair.locator('.opair-display.phone')).toBeHidden();
  const display = pair.locator('.opair-display.pc');
  await expect(display).toBeVisible();
  const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
  // a tap on a quick pick only picks it
  const pick = pair.locator('.opair-side.left .opair-item').nth(1);
  const name = (await pick.getAttribute('aria-label'))!.split(',')[0];
  await pick.click({ force: true });
  await expect(display.locator('.opair-title')).toHaveText(name, { timeout: 5000 });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
  // a playlist (when there is one) shows as a rounded square, a song as a circle
  expect(await display.locator('.opair-disc').evaluate((e) => getComputedStyle(e).clipPath)).toContain('circle');
  const list = pair.locator('.opair-side.right .opair-item').first();
  if (await list.count()) {
    await list.click({ force: true });
    await expect(pair.locator('.opair-display.pc.right')).toBeVisible();
    expect(await pair.locator('.opair-display.pc.right .opair-disc').evaluate((e) => getComputedStyle(e).clipPath)).toContain('inset');
  }
  // every cover you can see inside the window (the half circles, 4 Dec: the covers beyond the five a side wait hidden, .far, round the back)
  const off = await pair.locator('.opair-slot:not(.far) .opair-item').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }).length);
  expect(off).toBe(0);
});
