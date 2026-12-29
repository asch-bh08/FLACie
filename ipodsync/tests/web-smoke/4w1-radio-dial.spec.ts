import { test, expect, type Page } from '@playwright/test';

// The station dial (4l9, 4w1; mockup radio-dial-2 A): a radio with a display and six keys, on the Radio page and in Now Playing's Up next.
// A key or an arrow changes at once; a swipe over the display says what it would change to and changes on release only.
test.use({ locale: 'en-GB' });

async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/radio');
  await expect(page.locator('.dab-key').nth(2)).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);   // (the lists come one after the other)
}
/** Words or buttons of the dial that are cut, or stick out of the screen. */
const cut = (page: Page, q: string) => page.evaluate((q) => {
  const out: string[] = []; if (document.documentElement.scrollWidth > innerWidth + 1) out.push('wider than the screen');
  for (const root of document.querySelectorAll<HTMLElement>(q)) {
    if (!root.offsetWidth) continue;
    for (const e of root.querySelectorAll<HTMLElement>('button, dt, dd, .dab-pill, .dab-air, .tuner-name, .dab-words')) {
      const b = e.getBoundingClientRect(); if (b.width < 2) continue;
      if (b.left < -1 || b.right > innerWidth + 1) out.push(`${e.className} off the screen`);
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`${e.className} ${e.textContent} cut`);
    }
  }
  return out;
}, q);

for (const [w, h] of [[1440, 900], [390, 844], [320, 700]] as const) {
  test(`the dial: keys, arrows, a swipe, Info (${w}x${h})`, async ({ page }) => {
    await open(page, w, h);
    const dab = page.locator('.radio-tune .dab'), screen = dab.locator('.dab-screen'), air = dab.getByTestId('dab-air'), keys = dab.locator('.dab-key');
    await expect(keys).toHaveCount(6);
    await expect(page.locator('.tuner-reel')).toHaveCount(0);
    const ids = await keys.evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.keyStop!));
    await keys.nth(1).click();
    await expect(air).toHaveText('ON AIR', { timeout: 15_000 }); await expect(dab).toHaveAttribute('data-station', ids[1]);
    await expect(keys.nth(1)).toHaveAttribute('aria-pressed', 'true');
    expect(await air.evaluate((e) => getComputedStyle(e).color)).toBe('rgb(255, 98, 89)');
    await expect(dab.locator('.dab-air > i')).toBeVisible();
    await expect(dab.locator('.dab-meter > i').first()).toHaveCSS('animation-name', 'dab-meter');
    // the dots are drawn
    expect(await dab.locator('.dab-ticker canvas').evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(100);
    // up, down, the arrow keys
    await dab.getByRole('button', { name: /^Station up/ }).click(); await expect(dab).toHaveAttribute('data-station', ids[2], { timeout: 15_000 });
    await screen.focus(); await page.keyboard.press('ArrowLeft'); await expect(dab).toHaveAttribute('data-station', ids[1], { timeout: 15_000 });
    // a swipe: held, it only says; let go, it changes. A short one changes nothing.
    await screen.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
    const b = (await screen.boundingBox())!, y = b.y + 40, x = b.x + b.width / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 30, y); await page.mouse.up();
    await page.waitForTimeout(700); await expect(dab).toHaveAttribute('data-station', ids[1]);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 40, y); await page.mouse.move(x - 100, y);
    await expect(dab.locator('.dab-say')).toHaveAttribute('data-will', /^Let go for /); await expect(dab).toHaveAttribute('data-station', ids[1]);
    await page.mouse.up(); await expect(dab).toHaveAttribute('data-station', ids[2], { timeout: 15_000 });
    // only what is known: no multiplex, no frequency
    const info = dab.getByRole('button', { name: 'INFO' }); await info.click(); await expect(dab.locator('.dab-facts')).toContainText('Internet stream');
    await expect(dab).not.toContainText(/multiplex|MHz|DAB\+/i);
    expect(await cut(page, '.radio-tune')).toEqual([]);
    await page.screenshot({ path: `test-results/shots/4w1-radio-${w}.png` });
    await info.click();
    // (a station with no adverts for the rest)
    await page.locator('.dab-list .tuner-stop', { hasText: 'Lab FM London' }).click(); await expect(dab.locator('.dab-top')).toContainText('Lab FM London', { timeout: 15_000 });
    // Now Playing: the same dial in Up next, no second list of stations, and on the cover's page the red sign, no seek bar
    if (w < 390) await page.setViewportSize({ width: 390, height: 844 });   // (the smallest reaches Up next through More: open it a size up)
    await page.locator('.player .bar-song').click();
    await expect(page.locator('.np-onair-chips .np-air')).toContainText(/on air/i, { timeout: 15_000 });
    await expect(page.locator('.np-onair-chips .np-air > i')).toBeVisible();
    await expect(page.getByTestId('np-onair').locator('.dab-meter > i').first()).toHaveCSS('animation-name', 'dab-meter');
    await expect(page.locator('.ls-ring input[type=range]')).toBeHidden();
    await page.waitForTimeout(500); const ok = page.locator('.ls-tip:visible button'); if (await ok.count()) await ok.click();
    await page.screenshot({ path: `test-results/shots/4w1-np-${w}.png` });
    await page.locator('.ls-stage > .ls-peek:visible').or(page.getByRole('tab', { name: 'Up next' })).first().click();
    await page.setViewportSize({ width: w, height: h });
    const np = page.getByTestId('np-tuner').locator('.dab'); await expect(np).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.upnext.radio-q .q-next-head')).toHaveCount(0);
    const was = await np.getAttribute('data-station'); await np.getByRole('button', { name: /^Station up/ }).click(); await expect(np).not.toHaveAttribute('data-station', was!, { timeout: 15_000 });
    await page.waitForTimeout(600);
    expect(await cut(page, '.np-tuner')).toEqual([]);
    await page.screenshot({ path: `test-results/shots/4w1-upnext-${w}.png` });
  });
}
