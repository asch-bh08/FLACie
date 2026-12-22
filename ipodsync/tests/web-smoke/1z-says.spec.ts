import { test, expect, Page } from '@playwright/test';

// 22 Dec (3s5): a short message is said by Now Playing's chip or the bar's second line; the pop-up only shows when neither is in sight, or when it has a button
async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/songs');
}
// the message in its place with the pop-up hidden, measured at that moment: it is gone in 2.5 s, which a busy PC can need between two checks
const said = async (page: Page, spot: string, inside: string) => (await page.waitForFunction(([spot, inside]) => {
  const e = document.querySelector(spot), pop = document.querySelector('.toast'); if (!e || pop?.getAttribute('data-quiet') !== '') return null; e.getAnimations().forEach((x) => x.finish());
  const t = e.lastElementChild!, r = e.getBoundingClientRect(), b = e.closest(inside)!.getBoundingClientRect();
  return { text: e.textContent ?? '', cut: t.scrollWidth - t.clientWidth, over: t.getBoundingClientRect().right - r.right, top: r.top - b.top, bottom: b.bottom - r.bottom, caps: getComputedStyle(e).textTransform };
}, [spot, inside] as const, { timeout: 15_000 })).jsonValue().then((x) => x!);
const heart = (page: Page) => page.locator('.track').first().locator('button[aria-label$="liked songs"]');
for (const [w, h] of [[360, 780], [1440, 900]] as const)
  test(`the bar, then the chip, says a short message and goes back, at ${w}x${h}`, async ({ page }) => {
    await open(page, w, h);
    // nothing playing: the pop-up, as before
    await heart(page).click(); await expect(page.locator('.toast')).toBeVisible(); await expect(page.locator('.toast')).not.toHaveAttribute('data-quiet', '');
    await expect(page.locator('.toast')).toHaveCount(0, { timeout: 5_000 });
    await page.locator('.track').first().locator('button.track-main').click(); await expect(page.locator('.player .bar-text')).toBeVisible();
    await heart(page).click();
    // all of it can be read, inside the bar
    const line = page.locator('.player .bar-text .says'), fits = await said(page, '.player .bar-text .says', '.player');
    expect(fits.text).toContain('liked songs'); expect(fits.cut).toBeLessThanOrEqual(1); expect(fits.top).toBeGreaterThanOrEqual(0); expect(fits.bottom).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `test-results/shots/says-bar-${w}.png` });
    // the longest one it may say (80 letters: Toast.Quiet) fits there too: put in the message's place while it is on
    await expect(line).toHaveCount(0, { timeout: 5_000 }); await heart(page).click();
    const longest = await (await page.waitForFunction(() => {
      const e = document.querySelector('.player .bar-text .says'); if (!e) return null; e.getAnimations().forEach((x) => x.finish());   // at rest, not on its way in
     
      const t = e.lastElementChild as HTMLElement, was = t.textContent; t.textContent = 'Added “A song with a name that is as long as they come, live” to liked songs now'; e.classList.add('long', 'longest');
      const b = e.closest('.player')!.getBoundingClientRect(), r = e.getBoundingClientRect(), out = { cutX: t.scrollWidth - t.clientWidth, cutY: t.scrollHeight - t.clientHeight, top: r.top - b.top, bottom: b.bottom - r.bottom }; t.textContent = was; return out;
    }, undefined, { timeout: 15_000 })).jsonValue();
    expect(longest!.cutX).toBeLessThanOrEqual(1); expect(longest!.cutY).toBeLessThanOrEqual(2); expect(longest!.top).toBeGreaterThanOrEqual(0); expect(longest!.bottom).toBeGreaterThanOrEqual(0);
    await expect(line).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.player .bar-text small').first()).toBeVisible();
    await page.getByRole('button', { name: 'Open Now Playing' }).click(); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible(); await page.waitForTimeout(900);
    await page.locator('.np button[aria-label$="liked songs"]:visible').first().click();
    // the whole message, in the app's own letters, clear of the heart beside it
    const chip = page.locator('.ls-chips .ls-chip.says'), c = await said(page, '.ls-chips .ls-chip.says', '.ls-chips');
    expect(c.text).toContain('liked songs'); expect(c.cut).toBeLessThanOrEqual(1); expect(c.over).toBeLessThanOrEqual(0); expect(c.caps).toBe('none');
    await page.screenshot({ path: `test-results/shots/says-chip-${w}.png` });
    await expect(chip).toHaveCount(0, { timeout: 5_000 }); await expect(page.locator('.ls-chips .ls-chip').first()).toBeVisible();
  });

test('a song that waits for the line is said once, in the bar', async ({ page }) => {
  await open(page, 360, 780);
  await page.route('**/stream?*', async (r) => { await new Promise((x) => setTimeout(x, 6_000)); await r.continue().catch(() => {}); });
  await page.locator('.track').first().locator('button.track-main').click();
  await expect(page.locator('.player .bar-text .says')).toContainText('Weak signal', { timeout: 8_000 });
});
