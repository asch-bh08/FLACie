import { test, expect } from '@playwright/test';

// One song, one cover (22 Dec, 3g4): the bar, Now Playing, the small cover beside the lyrics and the song's own menu all show the picture of the copy that plays.
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844], ['smallest phone', 320, 568], ['tablet', 820, 1180], ['wide window', 1920, 1080]] as const) {
  test(`the song playing has the same cover everywhere (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    // (the lab's songs last 3 s: looped, or the next one was on by the time the last places were looked at)
    await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.waitForTimeout(1500);
    await page.goto('/artist/Hires%20Lab');
    await page.getByRole('link', { name: /Lab Album/ }).first().click();
    await page.locator('.tracks .track-main').first().click();
    // a cover's picture without its size and version: "jf…~tag"
    const keys = (sel: string) => page.locator(sel).evaluateAll((els) => [...new Set(els.map((e) => /\/art\/([^?]+)/.exec((e as HTMLImageElement).currentSrc || (e as HTMLImageElement).src || '')?.[1]).filter(Boolean).map((k) => decodeURIComponent(k!)))]);
    await expect.poll(() => keys('.player img').then((k) => k.length), { timeout: 15_000 }).toBe(1);
    // the lab's songs last three seconds: on a busy machine the next one began between two looks, and two songs were compared (25 Dec)
    await page.evaluate(() => { for (const x of document.querySelectorAll('audio')) { x.addEventListener('playing', () => x.pause()); x.pause(); } });
    const [bar] = await keys('.player img'), seen: Record<string, string[]> = {};
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect.poll(() => keys('.living-sleeve img, .np img, .now-playing img').then((k) => k.length), { timeout: 15_000 }).toBeGreaterThan(0);
    // (its menu has no cover any more, 4n6: it starts with its buttons)
    await page.getByRole('button', { name: 'More options' }).first().click(); await expect(page.locator('.np-more .song-sheet .nps-tile').first()).toBeVisible(); await expect(page.locator('.np-more .song-sheet img')).toHaveCount(0); await page.keyboard.press('Escape');
    await page.locator('[role=tab][aria-label="Lyrics"]:visible, [role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    await expect(page.locator('.ls-side-cover img')).toBeAttached({ timeout: 15_000 });
    seen.lyrics = await keys('.ls-side-cover img');
    expect(seen).toEqual({ lyrics: [bar] });
    // 24 Dec: the cover is on the screen whole, and the next song's comes in both places together
    const box = await page.locator('.ls-side-cover img').first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, wide: innerWidth, drawn: (e as HTMLImageElement).naturalWidth }; });
    if (box.right > box.left) { expect(box.left).toBeGreaterThanOrEqual(0); expect(box.right).toBeLessThanOrEqual(box.wide); expect(box.drawn, 'a picture, not a broken one').toBeGreaterThan(0); }
    await page.keyboard.press('Escape'); await page.goto('/songs');
    await page.locator('.tracks .track-main').first().click();
    await expect.poll(async () => { const [b] = await keys('.player img'); return !!b && b !== bar; }, { timeout: 15_000 }).toBe(true);
    const [next] = await keys('.player img');
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect.poll(async () => (await keys('.ls-side-cover img, .ls-cover img, .living-sleeve .cover img')).includes(next), { timeout: 15_000 }).toBe(true);
    expect(await keys('.living-sleeve img'), 'nothing of the song before stays').not.toContain(bar);
  });
}

// 24 Dec, 3g4: covers that never come (offline, an error) leave no broken picture anywhere, and the song plays on
test('a cover that can not be had: no broken picture in the bar or Now Playing', async ({ page }) => {
  await page.route(/\/art\//, (r) => r.abort());
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForTimeout(1500);
  await page.goto('/songs'); await page.locator('.tracks .track-main').first().click();
  await page.locator('.player [aria-label="Open Now Playing"]').first().click(); await page.waitForTimeout(2500);
  const broken = () => page.locator('.player img, .living-sleeve img').evaluateAll((els) => els.filter((e) => { const i = e as HTMLImageElement, c = getComputedStyle(i); return i.complete && !i.naturalWidth && i.getBoundingClientRect().width > 4 && c.visibility !== 'hidden' && c.opacity !== '0' && c.display !== 'none'; }).map((e) => e.outerHTML.slice(0, 200)));
  await expect.poll(broken, { timeout: 8000 }).toEqual([]);   // (a cover that has just failed is hidden by the page's own answer, a moment later on a busy machine)
});
