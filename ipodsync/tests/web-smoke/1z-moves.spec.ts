import { test, expect, Page } from '@playwright/test';

// The owner's animation picks (17 Dec, 1y4, 2a1, 2a6): "…", on every
// page, button, menu and pop-up; and none of it under Animations off or for a computer asking for less motion.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(800);
}
const M = (page: Page, k: string) => page.evaluate((k) => (window as any).flacieMotion[k], k);

for (const [w, h] of [[1440, 900], [390, 844]] as const)
  test(`the pages move as picked (${w} wide)`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: h }); await signIn(page);
    // 3A: Home to Library slides forwards, back to Search slides backwards
    await page.locator('.rail-main a', { hasText: 'Library' }).click();
    await expect.poll(() => M(page, 'dir')).toBe(1);
    // (held still in the middle of it for the picture)
    await page.evaluate(async () => { await (window as any).flacieMotion.vt?.ready; for (const a of document.getAnimations()) if (a.timeline instanceof DocumentTimeline) { a.pause(); a.currentTime = 110; } });
    await page.screenshot({ path: `test-results/shots/moves-slide-${w}.png` });
    await page.evaluate(() => { for (const a of document.getAnimations()) if (a.playState === 'paused') a.play(); });
    await page.waitForTimeout(1500);
    await page.locator('.rail-main a', { hasText: 'Search' }).click();
    await expect.poll(() => M(page, 'dir')).toBe(-1);
    await page.waitForTimeout(1200);
    // 1A: an album lands after its cover; nothing is left moved, and the page is no wider than the window
    await page.goto('/albums'); await page.waitForTimeout(1200);
    await page.locator('a[href^="/album/"]').first().click();
    await expect.poll(async () => (await M(page, 'landed'))?.rows ?? 0, { timeout: 8000 }).toBeGreaterThan(0);
    await page.waitForTimeout(250); await page.screenshot({ path: `test-results/shots/moves-album-mid-${w}.png` });
    await page.waitForTimeout(2600);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    expect(await page.locator('.detail-head h1').evaluate((e) => getComputedStyle(e).transform)).toBe('none');
    await page.screenshot({ path: `test-results/shots/moves-album-${w}.png` });
    // 5A: the heart is pressed in, and throws no sparks (switched off by the owner, 21 Dec, 3o5)
    await page.locator('.track button[aria-label="Add to liked songs"]').first().click();
    await expect(page.locator('.track button[aria-label="Remove from liked songs"]').first()).toBeVisible();
    expect((await M(page, 'bursts')) ?? 0).toBe(0); await expect(page.locator('.m-burst')).toHaveCount(0);
    await page.waitForTimeout(800);
    // 11B: a button gives under a press and is as it was after
    const more = page.locator('.track button[aria-label^="More for"]').first();
    await more.click(); await expect(page.locator('.menu').first()).toBeVisible();
    await page.waitForTimeout(700); await page.screenshot({ path: `test-results/shots/moves-menu-${w}.png` });
    await page.keyboard.press('Escape');
    // 4A: typing knocks out what doesn't match
    await page.goto('/search?q=Velvet'); await expect(page.locator('main .track').first()).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(1200);
    await page.locator('main input').first().fill('Harbour');
    await expect.poll(async () => ((await M(page, 'sifted')) ?? 0) + ((await M(page, 'siftMoved')) ?? 0), { timeout: 8000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1600); await expect(page.locator('.mv-out')).toHaveCount(0);
    // selecting (2d8, owner 17 Dec: "…"): the choice picked springs into place, once; the one already on does nothing
    const picks = async () => (await M(page, 'picks')) ?? 0, p0 = await picks();
    const songsKind = page.getByRole('radiogroup', { name: 'Show only' }).getByRole('radio', { name: /^Songs/ });
    await songsKind.click(); await expect(songsKind).toHaveAttribute('aria-checked', 'true');
    await expect.poll(picks).toBe(p0 + 1);
    await songsKind.click(); await page.waitForTimeout(400); expect(await picks(), 'the one already chosen').toBe(p0 + 1);
    await page.waitForTimeout(600); expect(await songsKind.evaluate((e) => e.getAnimations().filter((a) => a.id === 'mv-pick').length), 'nothing left moving').toBe(0);
    expect(errors).toEqual([]);
  });

test('less motion: none of it moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.locator('.rail-main a', { hasText: 'Library' }).click(); await page.waitForTimeout(800);
  await page.goto('/songs'); await page.locator('.track button[aria-label="Add to liked songs"]').first().click();
  expect(await M(page, 'bursts')).toBeUndefined(); expect(await M(page, 'runs')).toBe(0);
  await page.goto('/search?q=Velvet'); await expect(page.locator('main .track').first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('radiogroup', { name: 'Show only' }).getByRole('radio', { name: /^Songs/ }).click(); await page.waitForTimeout(300);
  expect(await M(page, 'picks'), 'no pop when picking').toBeUndefined();
});
