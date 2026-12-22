import { test, expect } from '@playwright/test';

// One song, one cover (22 Dec, 3g4): the bar, Now Playing, the small cover beside the lyrics and the song's own menu all show the picture of the copy that plays.
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`the song playing has the same cover everywhere (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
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
    const [bar] = await keys('.player img'), seen: Record<string, string[]> = {};
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect.poll(() => keys('.living-sleeve img, .np img, .now-playing img').then((k) => k.length), { timeout: 15_000 }).toBeGreaterThan(0);
    seen.menu = await (async () => { await page.getByRole('button', { name: 'More options' }).first().click(); await expect(page.locator('.nps-head img')).toBeVisible(); const k = await keys('.nps-head img'); await page.keyboard.press('Escape'); return k; })();
    await page.locator('[role=tab][aria-label="Lyrics"]:visible, [role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click();
    await expect(page.locator('.ls-side-cover img')).toBeAttached({ timeout: 15_000 });
    seen.lyrics = await keys('.ls-side-cover img');
    expect(seen).toEqual({ menu: [bar], lyrics: [bar] });
  });
}
