import { test, expect, type Page } from '@playwright/test';

// 2f0 (owner, 18 Dec, web Home: "…"): the song cards in a Home
// row are all one size with even gaps (they only fade in as the row scrolls, no shrinking or sliding), and pointing at one lights its cover, not a
// box round the cover and its words.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(2500);
}
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`Home song cards are even, and only the cover lights up (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/'); await page.waitForTimeout(2500);
    // the first row with enough songs to compare: tests before this one can leave a row with a single song (22 Dec)
    const row = page.locator('section.shelf .row-scroll:has(> .song-card ~ .song-card)').first();
    await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
    const boxes = await row.locator(':scope > .song-card .cover').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.right > 0 && r.left < window.innerWidth).map((r) => ({ x: r.left, w: r.width, h: r.height })));
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    for (const b of boxes) { expect(Math.abs(b.w - boxes[0].w)).toBeLessThanOrEqual(2); expect(Math.abs(b.h - boxes[0].h)).toBeLessThanOrEqual(2); }   /* (sub-pixel) */
    const gaps = boxes.slice(1).map((b, i) => b.x - (boxes[i].x + boxes[i].w));
    for (const g of gaps) expect(Math.abs(g - gaps[0])).toBeLessThanOrEqual(2);
    if (w > 600) {
      const card = row.locator(':scope > .song-card').nth(1);
      await card.hover(); await page.waitForTimeout(500);
      expect(await card.evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      // no shadow, lift or growth on the card itself (that drew the box round the words): only its cover lifts
      const st = await card.evaluate((e) => { const c = getComputedStyle(e); return { sh: c.boxShadow, tr: c.transform, sc: c.scale }; });
      expect(st.sh).toBe('none'); expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(st.tr); expect(['none', '1']).toContain(st.sc);
      await page.screenshot({ path: `test-results/2f0-home-${w}.png` });
    }
  });
}
