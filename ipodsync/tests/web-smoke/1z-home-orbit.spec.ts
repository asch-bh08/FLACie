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
  test(`the circle selector on a ${name}: hover shows it in the display, a click only chooses, Play plays`, async ({ page }) => {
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
    const first = await title.textContent();
    await items.nth(2).hover();
    await expect(title).not.toHaveText(first!, { timeout: 5000 });
    const third = await title.textContent();
    const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
    await items.nth(2).click();
    await page.mouse.move(5, 5);
    await expect(title).toHaveText(third!);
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

test('the circle selector on a phone: a half circle on the edge, a swipe turns it and picks, never plays', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const side = page.getByRole('region', { name: 'Quick picks', exact: true });
  await expect(side).toBeVisible({ timeout: 30_000 });
  await side.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(800);
  const title = side.locator('.opair-display.phone .opair-title');
  await expect(title).toBeVisible();
  const before = await title.textContent();
  const stage = (await side.locator('.opair-stage').boundingBox())!;
  const playingBefore = await page.evaluate(() => (window as any).flacie.playing());
  // a SIDEWAYS swipe on the half circle turns it (up and down scroll the page; owner, 2 Dec); a mouse drag stands in for the finger
  await page.mouse.move(stage.x + 40, stage.y + stage.height * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(stage.x + 40 + i * 15, stage.y + stage.height * 0.5);
  await page.mouse.up();
  // and an up-and-down swipe there scrolls the page, the half circle stays put
  const turned = await side.locator('[data-orbit-turn]').getAttribute('data-turn');
  await page.mouse.move(stage.x + 40, stage.y + stage.height * 0.6); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(stage.x + 40, stage.y + stage.height * 0.6 - i * 15);
  await page.mouse.up();
  expect(await side.locator('[data-orbit-turn]').getAttribute('data-turn')).toBe(turned);
  await expect(title).not.toHaveText(before!, { timeout: 5000 });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).flacie.playing())).toBe(playingBefore);
  // the covers of the half circle stay inside the window
  const off = await side.locator('.opair-slot:not(.off) .opair-item').evaluateAll((els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).length);
  expect(off).toBe(0);
});
